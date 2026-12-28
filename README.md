# Pinterest Inspiration for Claude (unofficial)

A Claude plugin that finds ideas on Pinterest and shows them as pictures beside your chat. You can also connect your own Pinterest account, so Claude can work with your boards and Pins through the official [Pinterest v5 API](https://developers.pinterest.com/docs/api/v5/).

This project is not made, endorsed or supported by Pinterest or Anthropic.

## Install

You need [Node.js](https://nodejs.org) 20.12 or newer. In Claude Code:

```
/plugin install pinterest-inspiration --marketplace 4kanksh/claude-pinterest-inspiration
```

From a copy on your computer:

```
claude plugin marketplace add "/full/path/to/claude-pinterest-inspiration"
claude plugin install pinterest-inspiration@pinterest-inspiration
```

The three Pinterest settings are optional. Leave them empty if you only want to find ideas.

## Find ideas

```
/pinterest-inspiration:find a small rented balcony, low budget, lots of plants
```

Or just ask: "find me some Pinterest ideas for a home office".

- **You get a picture board:** a few directions, each with its Pins shown as pictures. Select a picture to open its Pin. This needs no Pinterest login.
- **In the Claude desktop app,** the board opens in the Browser pane beside the chat, with Pinterest's own search in another tab. Pinterest may ask you to log in before you can browse that one.
- **In a terminal or editor,** you get addresses to open in your browser.
- **The agent** (`pinterest-scout`) chooses the directions and Pins. It uses web search limited to pinterest.com. It reads titles and descriptions, not the pictures, and doesn't scrape Pinterest's pages.

### How the pictures work

The board is a page served from your own computer to your own computer, and it lasts until the Claude session ends. Titles and pictures come from Pinterest's public embed service and load straight from Pinterest, so nothing is copied or saved. Pins that were deleted or have no preview are left out.

## Connector tools

All of these except `show_picture_board` need a connected account.

| Area | Tools |
| --- | --- |
| Account | `connect_account`, `get_account`, `get_account_analytics` |
| Boards | `list_boards`, `get_board`, `list_board_sections`, `search_my_boards`, `create_board` |
| Pins | `list_pins`, `list_board_pins`, `get_pin`, `search_my_pins`, `get_pin_analytics`, `create_pin`, `update_pin`, `delete_pin` |
| Pictures | `show_picture_board` |
| All of Pinterest | `search_pinterest` (a Pinterest beta feature that most apps can't use) |

The connector can't read your home feed, and it doesn't create video or carousel Pins. The agent can only use tools that read.

## Limits set by Pinterest

- You need your own Pinterest developer app, and Pinterest reviews each one before it works.
- New apps get **Trial** access: 1,000 requests a day, and Pins and boards they create are visible only to you. Public Pins need **Standard** access, which you request from Pinterest.
- Pinterest may refuse to show a newer app some boards and Pins that belong to other people.

## Connect your account (optional)

1. **Create an app** at [developers.pinterest.com/apps](https://developers.pinterest.com/apps/) and wait for Trial access.
2. **Add this redirect URI** to the app, exactly as written: `http://localhost:8085/callback`
3. **Enter the app ID and app secret** in the plugin's settings.
4. **Ask Claude to connect your Pinterest account,** and approve it in the browser page that opens.

For a quick read-only trial, put a production access token from your app's page in the plugin's settings instead. These tokens don't cover secret boards or the search tools, and stop working after 24 hours.

### Use the connector without the plugin

Copy `.env.example` to `.env` and fill in the app ID and secret. Then run `npm install` and `npm run login`, and add the connector to your MCP client with the command `node` and the full path to `src/index.js`.

### Sandbox

Set `PINTEREST_ENV=sandbox` to use Pinterest's test environment. It needs its own token or login.

## Your credentials

- Claude Code keeps the app secret and access token you enter in the plugin's settings in its credential store. If you use `.env` instead, git ignores that file.
- Connecting saves your login, unencrypted, in `.pinterest-mcp` in your home folder. Delete that folder to remove it from this computer.
- The connector sends them only to Pinterest's API.
- If your app secret or a token is ever exposed, reset it on Pinterest's developer site.

Claude can publish and delete Pins with this connector, so read its permission prompts before you approve them.

## Development

```
npm install
npm run build
npm test
```

The plugin runs `dist/index.js`, so run the build and commit `dist` after changing anything in `src`. The tests use a fake Pinterest and need no account. To try the plugin without installing it, run `claude --plugin-dir .` in this folder.
