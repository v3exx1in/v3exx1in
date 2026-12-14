# Listening room

The website's [listening room](./index.html#listening-history) can show the song currently playing and your eight most recent Spotify tracks. The browser runs the integration from [spotify.js](./spotify.js); this Markdown page is the setup guide.

## Connect Spotify

1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Open **Spotify setup** in the listening-room panel and copy the displayed redirect URI into your Spotify app's Redirect URIs. It must match exactly.
3. Paste your app's **Client ID** into the panel and select **Save Client ID**.
4. Select **Connect Spotify** and approve the requested permissions.

The site uses Spotify's Authorization Code with PKCE flow. It does not need or store a client secret. The Client ID is saved in this browser; access and refresh tokens remain in the current browser session. The requested permissions are only for currently playing and recently played tracks.

This is a manual account connection, not automatic detection by Spotify until you authorize it. To disconnect and clear the session tokens, use **Disconnect Spotify** in the listening-room panel.

[Back to the home page](./index.html)