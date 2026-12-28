---
name: find
description: Find ideas and inspiration on Pinterest. Opens Pinterest's search beside the chat and shows the best ideas as pictures, grouped by direction. Use when the user asks for inspiration, ideas, a moodboard or a look "from Pinterest", or asks to open or search Pinterest.
argument-hint: "[what you want ideas for]"
---

# Find inspiration on Pinterest

Request: $ARGUMENTS

If the request is empty, use what the conversation is about. If that gives no topic either, ask what they want ideas for and stop.

## 1. Open Pinterest beside the chat

Turn the request into a short Pinterest search of two to six words. Leave out names, addresses and other personal details. The address is `https://www.pinterest.com/search/pins/?q=` followed by the search, URL-encoded.

Open it before searching, so there is something to look at straight away:

- **Claude desktop app** (tools whose names end in `Claude_Browser__preview_start` and `Claude_Browser__navigate`): if a Pinterest tab is already open, `navigate` that tab. Otherwise call `preview_start` with the address as `url`. Then bring it to the front with `mcp__ccd_view__show_pane`, `pane: "preview"`. Any of these may be deferred: load them with ToolSearch first. If `show_pane` is missing or says nothing was shown, tell the user to open the Browser pane.
- **Anywhere else:** there is no pane to open. Give the address as a link and carry on.

If Pinterest asks for a login, tell the user they can log in there themselves. Never type a login, get around the login box, or sign up for them. The page is for the user to browse: don't collect results by reading or scrolling it. This applies to Pinterest's pages, not to the picture board.

## 2. Send the agent

Start the `pinterest-inspiration:pinterest-scout` agent with the request and any details that matter, such as budget, size, colours or what they already dislike. Say whether to look at their own boards.

## 3. Share the results

The user wants to see pictures, not a list of links.

1. Call this plugin's `show_picture_board` tool with the agent's directions and Pin addresses.
2. Open the address it returns in the Browser pane, in a new tab in front of the Pinterest search, with `preview_start`. Then call `show_pane` again if it exists. Where there is no Browser pane, give the user the address to open in their browser.
3. Reply with one short line for each direction, and anything the agent said limited the search. Leave out the Pin links: each picture opens its Pin. Don't describe the pictures unless you have looked at them.

If the tool fails or isn't available, give the directions with their links and say why there are no pictures.

Then ask which direction they like. When they pick one or change the brief, send the agent again for that direction and show a new board.

Save, create or change a Pin or board only when the user asks for it.
