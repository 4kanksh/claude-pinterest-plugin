---
name: find
description: Find ideas and inspiration on Pinterest and show them as pictures in the chat, grouped by direction, with a "More like this" button on each. Use when the user asks for inspiration, ideas, a moodboard or a look "from Pinterest", asks for more like a picture this plugin showed (by its number, its Pin address or its button), or asks to open or search Pinterest.
argument-hint: "[what you want ideas for]"
---

# Find inspiration on Pinterest

Request: $ARGUMENTS

If the request is empty, use what the conversation is about. If that gives no topic either, ask what they want ideas for and stop.

The user wants to see pictures in the chat, not a list of links and not a separate pane.

## New ideas

1. Start the `pinterest-inspiration:pinterest-scout` agent with the request and any details that matter, such as budget, size, colours or what they already dislike. Say whether to look at their own boards.
2. Call this plugin's `show_pictures` tool with the agent's directions and Pin addresses.

## More like one picture

The request names a Pin address or a picture's number. Numbers are in the last `show_pictures` result.

1. Call `look_at_pin` with that Pin's address, and look at the picture: subject, style, colours, mood, and whether it is tall or wide.
2. Send the agent those traits as one narrow request, for two or three close variations. Give it the addresses of the Pins already shown, to leave out.
3. Call `show_pictures` with what it returns.

## After the pictures

Reply with one short line for each direction, and anything the agent said limited the search. Leave out the Pin links: each picture opens its Pin. Don't describe pictures you haven't looked at. Mention once that they can use "More like this" or say a picture's number.

If the result has `shown_in_chat: false`, this app can't draw pictures in the chat. Open `open_this_page_instead` in the Browser pane if there is one (a tool ending in `Claude_Browser__preview_start`, then `mcp__ccd_view__show_pane` with `pane: "preview"`; load them with ToolSearch if needed). Otherwise give the user the address. Say why it opened there. That page has no buttons, so they ask by number.

If `show_pictures` fails or isn't available, give the directions with their links and say why there are no pictures.

## Opening Pinterest itself

Only when the user asks to open or browse Pinterest: open `https://www.pinterest.com/search/pins/?q=` followed by a short URL-encoded search, in the Browser pane if there is one, or give it as a link. Leave names, addresses and other personal details out of the search. If Pinterest asks for a login, the user does that themselves: never type a login, get around the login box, or sign up for them. "Continue with Google" may not open in the Browser pane; email and password is the way in there. Don't collect results by reading or scrolling Pinterest's pages.

Save, create or change a Pin or board only when the user asks for it.
