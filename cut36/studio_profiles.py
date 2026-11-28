"""Accounts for the loopback Studio server's shared workspace."""

from contextlib import closing, contextmanager
import hashlib
import hmac
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time

SESSION_SECONDS = 30 * 24 * 60 * 60
COOKIE = "cut36_profile"
PROFILE_ROUTE = re.compile(r"/api/profile(?:/(register|sign-in|sign-out))?")
TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")
USERNAME = re.compile(r"[A-Za-z0-9_.-]{3,32}")


class ProfileError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def username_value(value):
    if not isinstance(value, str) or not USERNAME.fullmatch(value.strip()):
        raise ProfileError("Use 3–32 letters, numbers, periods, underscores, or hyphens.")
    return value.strip()


def display_name_value(value):
    if not isinstance(value, str) or len(value.strip()) > 60 or (value and not value.isprintable()):
        raise ProfileError("Enter a display name of up to 60 characters.")
    return value.strip()


def password_value(value, minimum=1):
    if isinstance(value, str) and minimum <= len(value) <= 128:
        try:
            return value.encode("utf-8")
        except UnicodeError:
            pass
    raise ProfileError("Use a password of 8–128 characters.")


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password, salt, 600_000)


def verify_password(value, account):
    try:
        password = password_value(value)
    except ProfileError:
        raise ProfileError("The username or password is incorrect.", 401) from None
    salt = account["salt"] if account else bytes(16)
    expected = account["password_hash"] if account else bytes(32)
    if not hmac.compare_digest(password_hash(password, salt), expected) or account is None:
        raise ProfileError("The username or password is incorrect.", 401)


def public_profile(account):
    if account:
        return {"username": account["username"], "displayName": account["display_name"]}
    return None


def token_hash(token):
    return hashlib.sha256(token.encode("ascii")).digest()


class ProfileStore:
    def __init__(self, directory):
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.path = Path(directory) / "profiles.sqlite3"
        fd = os.open(self.path, os.O_CREAT | os.O_RDWR, 0o600)
        os.close(fd)
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS profiles (
                    id INTEGER PRIMARY KEY,
                    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
                    display_name TEXT NOT NULL,
                    salt BLOB NOT NULL,
                    password_hash BLOB NOT NULL
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash BLOB PRIMARY KEY,
                    profile_id INTEGER NOT NULL REFERENCES profiles(id),
                    expires_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS sessions_profile ON sessions(profile_id);
            """)

    @contextmanager
    def connect(self, *, write=False):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.row_factory = sqlite3.Row
            if write:
                db.execute("BEGIN IMMEDIATE")
            yield db

    def account_for_session(self, db, token):
        if not token or not TOKEN.fullmatch(token):
            return None
        return db.execute(
            "SELECT profiles.* FROM sessions JOIN profiles ON profiles.id = sessions.profile_id "
            "WHERE token_hash = ? AND expires_at > ?", (token_hash(token), int(time.time()))
        ).fetchone()

    def current(self, token):
        with self.connect() as db:
            return public_profile(self.account_for_session(db, token))

    def revoke(self, db, token):
        if token and TOKEN.fullmatch(token):
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(token),))

    def create_session(self, db, profile_id, previous=None):
        self.revoke(db, previous)
        now = int(time.time())
        db.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
        token = secrets.token_urlsafe(32)
        db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (token_hash(token), profile_id, now + SESSION_SECONDS))
        return token

    def register(self, data, previous):
        username = username_value(data.get("username"))
        display_name = display_name_value(data.get("displayName", ""))
        password = password_value(data.get("password"), minimum=8)
        with self.connect(write=True) as db:
            if db.execute("SELECT 1 FROM profiles WHERE username = ?", (username,)).fetchone():
                raise ProfileError("That username is already in use.", 409)
            salt = secrets.token_bytes(16)
            created = db.execute(
                "INSERT INTO profiles (username, display_name, salt, password_hash) VALUES (?, ?, ?, ?)",
                (username, display_name, salt, password_hash(password, salt)),
            )
            return {"username": username, "displayName": display_name}, self.create_session(db, created.lastrowid, previous)

    def sign_in(self, data, previous):
        try:
            username = username_value(data.get("username"))
        except ProfileError:
            raise ProfileError("The username or password is incorrect.", 401) from None
        with self.connect(write=True) as db:
            account = db.execute("SELECT * FROM profiles WHERE username = ?", (username,)).fetchone()
            verify_password(data.get("password"), account)
            return public_profile(account), self.create_session(db, account["id"], previous)

    def sign_out(self, token):
        with self.connect(write=True) as db:
            self.revoke(db, token)

    def edit(self, data, token):
        with self.connect(write=True) as db:
            account = self.account_for_session(db, token)
            if not account:
                raise ProfileError("Sign in to edit your profile.", 401)
            username = username_value(data.get("username"))
            display_name = display_name_value(data.get("displayName"))
            new_password = data.get("newPassword", "")
            if username != account["username"] or new_password != "":
                verify_password(data.get("currentPassword"), account)
            if db.execute("SELECT 1 FROM profiles WHERE username = ? AND id != ?", (username, account["id"])).fetchone():
                raise ProfileError("That username is already in use.", 409)
            db.execute(
                "UPDATE profiles SET username = ?, display_name = ? WHERE id = ?",
                (username, display_name, account["id"]),
            )
            new_token = None
            if new_password != "":
                password = password_value(new_password, minimum=8)
                salt = secrets.token_bytes(16)
                db.execute("UPDATE profiles SET salt = ?, password_hash = ? WHERE id = ?",
                           (salt, password_hash(password, salt), account["id"]))
                db.execute("DELETE FROM sessions WHERE profile_id = ?", (account["id"],))
                new_token = self.create_session(db, account["id"])
            return {"username": username, "displayName": display_name}, new_token
