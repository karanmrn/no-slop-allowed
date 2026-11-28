# Use Cut36 from chat

Open the Cut36 desktop app on the computer that will render your film. Then ask your connected assistant, “Make a Reel for our bakery opening, compare the two openings, and show me the selected cut.” The assistant starts a job, checks its progress, and can save your preferred opening. The playback and download links open on the Studio computer. Renders can use the fal account configured there.

## Claude Desktop

Download **Cut36.mcpb** from the release assets. On macOS or Windows, open **Claude Settings → Desktop app → Extensions → Manage → Advanced settings → Install Extension** and choose the file. If your organization manages extensions, its owner can upload the same file to the workspace registry. The bundle includes the Python packages for Apple silicon Macs and x64 Windows. A compatible Claude Desktop with the uv runtime can provision Python 3.14 on first use. [Cut36 releases](https://github.com/karanmrn/no-slop-allowed/releases) · [Claude Desktop installation guide](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)

## Claude Code

Install uv on the Studio computer, then run these commands in a terminal. Open a new Claude Code session and check that Cut36 appears in `/mcp`. [Install uv](https://docs.astral.sh/uv/getting-started/installation/) · [Claude Code marketplaces](https://code.claude.com/docs/en/plugin-marketplaces)

```sh
claude plugin marketplace add karanmrn/no-slop-allowed
claude plugin install cut36@cut36-studio
```

## ChatGPT through a private tunnel

1. Install OpenAI’s `tunnel-client` on the Studio computer. Create a tunnel in the Platform organization and associate it with the ChatGPT workspace that will use Cut36. Creating the tunnel requires **Tunnels Read + Manage**. Grant its runtime key and the operator **Tunnels Read + Use**. Set `CONTROL_PLANE_API_KEY` through your local secret manager. [Platform tunnel settings](https://platform.openai.com/settings/organization/tunnels) · [Secure MCP Tunnel guide](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) · [Official client downloads](https://github.com/openai/tunnel-client/releases/latest)
2. Clone the Cut36 repository and install uv on this computer. From the checkout, configure the tunnel to launch the local stdio server. Replace the sample tunnel ID and path with yours. Keep the client running while using Cut36. [Tunnel client onboarding](https://github.com/openai/tunnel-client/blob/master/docs/onboarding.md)

   ```sh
   tunnel-client init --sample sample_mcp_stdio_local --profile cut36 \
     --tunnel-id YOUR_TUNNEL_ID \
     --mcp-command 'uv run --locked --directory "/absolute/path/to/no-slop-allowed/plugins/cut36" python server.py'
   tunnel-client doctor --profile cut36 --explain
   tunnel-client run --profile cut36
   ```

3. In **ChatGPT Plugins**, choose **+ → Add custom MCP server** and select **Tunnel**. Choose your Cut36 tunnel, select **No authentication** for the private stdio server, review the tools, and create and install the plugin. In a new chat, select Cut36 from the `@` menu. Workspace access determines who can issue render and selection requests on this Studio. [Connect a private plugin to ChatGPT](https://developers.openai.com/plugins/deploy/connect-chatgpt)

## Build the desktop extension

From the repository root, run the following with Python 3.14, uv, Node.js, and npm installed. The build fetches wheels named in the server lockfile, verifies their SHA-256 digests, and packs them with the official MCPB CLI. [MCPB CLI](https://github.com/modelcontextprotocol/mcpb/blob/main/CLI.md)

```sh
python3.14 scripts/build_mcpb.py dist/Cut36.mcpb
```

## Grok

On the Studio computer, run this from the repository root with uv and Grok Build installed. Grok's MCP doctor should discover three tools.

```sh
grok mcp add --scope user cut36 uv -- run --locked --directory "$PWD/plugins/cut36" python server.py
grok mcp doctor cut36
```

For Grok.com, choose **New Connector → Custom** and supply an authenticated public HTTPS MCP endpoint. Keep Studio on the rendering computer and forward the connector to the bridge’s Streamable HTTP endpoint through an authenticated proxy or tunnel, preserving the local Host header and supplying its bearer credential. The download website serves installers. Each user runs their own bridge. [Grok connectors](https://docs.x.ai/grok/connectors) · [Grok tunnel setup](https://docs.x.ai/grok/connectors/custom-mcp-tunneling)
