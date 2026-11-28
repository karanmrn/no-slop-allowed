"""Product-specific creative direction through fal's OpenRouter text endpoint.

Endpoint schema: https://fal.ai/models/openrouter/router/api
Model identifier: https://openrouter.ai/openai/gpt-4o-mini
"""

import json
import os
import re

from .fal_queue import queue_json


ENDPOINT = "openrouter/router"
MODEL = "openai/gpt-4o-mini"
PROFILES = {
    "percussive": "A beat in three gestures",
    "athletic": "Before the crowd",
    "warm": "One continuous pour",
    "quiet": "The missing decision",
    "observational": "A moment in use",
    "graphic": "The visual proof",
}
SYSTEM_PROMPT = """You direct twelve-second portrait films. Use the supplied brief as source material.
Propose two or three contrasting product-specific concepts. For each, name a distinct opening
image and quote a short, exact piece of the brief supporting that choice. Select the concept that
best demonstrates this product's benefit through a visible action and consequence. State your
editorial reason in one sentence. Avoid unsupported product features or claims.

Plan exactly three linked shots of the chosen concept. Each has different, legible on-screen
copy of at most eight words (max 60 characters) and a standalone cinematic image description.
In each description specify composition, action and a shared concrete continuity detail.
Use plain props. Omit brand names, URLs, captions, readable type, and quoted words from images.
When the product is software, portray a specific human task or relevant nonverbal interface.
The title must be a short exact product or brand phrase occurring in the brief.
The seed is a variation cue, not a product fact.

Return one JSON object. Keys: title, concepts (array of objects with name, opening, evidence),
winner (zero-based integer index), rationale, style (one of percussive, athletic, warm, quiet,
observational, graphic), beats (array of objects with copy and image_prompt)."""


def _text(item, key, maximum, minimum=1):
    value = item.get(key)
    if not isinstance(value, str):
        raise ValueError
    value = ' '.join(value.split())
    if not minimum <= len(value) <= maximum:
        raise ValueError
    return value


def _validate(raw, brief):
    if not isinstance(raw, dict):
        raise ValueError
    source = ' '.join(brief.split()).casefold()
    title = _text(raw, 'title', 80)
    concepts = raw.get('concepts')
    if title.casefold() not in source or not isinstance(concepts, list) or not 2 <= len(concepts) <= 3:
        raise ValueError
    names, openings = [], []
    for concept in concepts:
        if not isinstance(concept, dict):
            raise ValueError
        name = _text(concept, 'name', 80)
        opening = _text(concept, 'opening', 600)
        evidence = _text(concept, 'evidence', 350)
        if evidence.casefold() not in source:
            raise ValueError
        names.append(name)
        openings.append(opening.casefold())
    winner = raw.get('winner')
    style = raw.get('style')
    if (len({name.casefold() for name in names}) != len(names) or len(set(openings)) != len(names)
            or type(winner) is not int or not 0 <= winner < len(names)
            or not isinstance(style, str) or style not in PROFILES):
        raise ValueError
    raw_beats = raw.get('beats')
    if not isinstance(raw_beats, list) or len(raw_beats) != 3:
        raise ValueError
    beats = []
    for beat in raw_beats:
        if not isinstance(beat, dict):
            raise ValueError
        copy = _text(beat, 'copy', 60)
        if len(copy.split()) > 8 or any(len(word) > 28 for word in copy.split()):
            raise ValueError
        image = _text(beat, 'image_prompt', 1800, 35)
        image = re.sub(r'(?i)\b(?:https?://|www\.)\S+', '', image)
        image = re.sub(r'(?<!\w)' + re.escape(title) + r'(?!\w)', 'the product', image, flags=re.I)
        image = ' '.join(image.split())
        if len(image) < 35:
            raise ValueError
        beats.append({'copy': copy, 'image_prompt': image + ' Vertical 9:16 photograph. Unlettered props and clean frame edges.'})
    if any(len({beat[key].casefold() for beat in beats}) != 3 for key in ('copy', 'image_prompt')):
        raise ValueError
    return {'title': title, 'concepts': names, 'selected_concept': names[winner],
            'edit_profile': PROFILES[style], 'rationale': _text(raw, 'rationale', 800), 'beats': beats}


def choose(brief: str, seed: int, decision: dict | None = None) -> tuple[dict, dict]:
    """Return the validated film plan and actual provider call for the run trace."""
    key = os.environ.get('FAL_KEY', '').strip()
    if not key:
        raise RuntimeError('fal creative direction requires FAL_KEY.')
    if not isinstance(brief, str) or not brief.strip() or key in brief:
        raise RuntimeError('A nonempty product brief free of credentials is required.')
    request = {'brief': brief, 'variation': seed}
    system_prompt = SYSTEM_PROMPT
    if decision and decision.get('opening'):
        request['editorial_evidence'] = {
            'opening_focus': decision['opening']['focus'],
            'observed_technique': (decision.get('reference') or {}).get('editing_note'),
            'audience_question': (decision.get('audience') or {}).get('question'),
        }
        system_prompt += ("\nEditorial evidence is observational input. Consider its opening and audience "
                          "question when comparing concepts. Quote product facts solely from the brief.")
    args = {'model': MODEL, 'system_prompt': system_prompt,
            'prompt': json.dumps(request, ensure_ascii=False),
            'reasoning': False, 'temperature': 0.8, 'max_tokens': 1600}
    envelope = queue_json(ENDPOINT, args, timeout=50, limit=128 * 1024)
    try:
        if not isinstance(envelope, dict) or envelope.get('partial'):
            raise ValueError
        text = envelope['output']
        if not isinstance(text, str) or key in text:
            raise ValueError
        text = text.strip()
        fence = re.fullmatch(r'```(?:json)?\s*([\s\S]*?)\s*```', text, flags=re.I)
        result = json.loads(fence.group(1) if fence else text)
        plan = _validate(result, brief)
    except (ValueError, KeyError, TypeError, RecursionError):
        raise RuntimeError('fal creative direction returned an incomplete or invalid plan.') from None
    return plan, {'tool': ENDPOINT, 'model': MODEL, 'arguments': args, 'result': {'output': text}}
