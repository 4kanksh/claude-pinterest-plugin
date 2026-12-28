# Pinterest Plugin for Claude (unofficial)

![Asking for Pinterest inspiration for dark theme wallpaper, answered with numbered pictures in three groups, each with a More like this button](docs/dark-wallpapers.jpg)

*The plugin's gallery with real results for this request, shown in a simple chat frame. The pictures belong to their creators.*

A Claude plugin that finds ideas on Pinterest and shows them as pictures in your chat. You can also connect your own Pinterest account, so Claude can work with your boards and Pins through the official [Pinterest v5 API](https://developers.pinterest.com/docs/api/v5/).

This project is not made, endorsed or supported by Pinterest or Anthropic.

## Install

You need [Node.js](https://nodejs.org) 20.12 or newer. In Claude Code:

```
/plugin install pinterest-plugin --marketplace 4kanksh/claude-pinterest-plugin
```

From a copy on your computer:

```
claude plugin marketplace add "/full/path/to/claude-pinterest-plugin"
claude plugin install pinterest-plugin@pinterest-plugin
```

The three Pinterest settings are optional. Leave them empty if you only want to find ideas.

## Find ideas

```
/pinterest-plugin:find a small rented balcony, low budget, lots of plants
```

Or just ask: "find me some Pinterest ideas for a home office".

- **You get pictures in the chat,** numbered and grouped into a few directions. Select a picture to open its Pin. This needs no Pinterest login.
- **Select "More like this"** under a picture, or say "more like number 7". Claude looks at that picture and finds others in the same style.
- **Where the chat can't draw pictures,** such as in a terminal, they open as a page instead, and you ask for more by number.
- **The agent** (`pinterest-scout`) chooses the directions and Pins. It uses web search limited to pinterest.com. It reads titles and descriptions, not the pictures, and doesn't scrape Pinterest's pages.

### How the pictures work

Titles and pictures come from Pinterest's public embed service. The pictures load straight from Pinterest, so the plugin doesn't save copies. Pins that were deleted or have no preview are left out. When you ask for more like one picture, that picture is sent to Claude so it can see the style.

The gallery uses [MCP Apps](https://modelcontextprotocol.io/docs/extensions/apps), so it needs an app that supports them. The fallback page is served from your own computer to your own computer, and lasts until the Claude session ends.

## Connector tools

All of these except `show_pictures` and `look_at_pin` need a connected account.

| Area | Tools |
| --- | --- |
| Account | `connect_account`, `get_account`, `get_account_analytics` |
| Boards | `list_boards`, `get_board`, `list_board_sections`, `search_my_boards`, `create_board` |
| Pins | `list_pins`, `list_board_pins`, `get_pin`, `search_my_pins`, `get_pin_analytics`, `create_pin`, `update_pin`, `delete_pin` |
| Pictures | `show_pictures`, `look_at_pin` |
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

The plugin runs `dist/index.js`, so run the build and commit `dist` after changing anything in `src`. If a bundled library is added or updated, update `THIRD-PARTY-NOTICES.txt` too. The tests use a fake Pinterest and need no account. To try the plugin without installing it, run `claude --plugin-dir .` in this folder.

## License

[MIT](LICENSE). It covers this project's own code. The wallpapers in the screenshot belong to their creators, and the libraries bundled into `dist/index.js` keep their own licenses, listed in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).
