(() => {
    const clientIdStorageKey = "v3exx1in.spotify-client-id";
    const tokenStorageKey = "v3exx1in.spotify-session";
    const stateStorageKey = "v3exx1in.spotify-oauth-state";
    const verifierStorageKey = "v3exx1in.spotify-code-verifier";
    const pendingClientStorageKey = "v3exx1in.spotify-pending-client";
    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    const scopes = ["user-read-currently-playing", "user-read-recently-played"];
    const apiBase = "https://api.spotify.com/v1";
    const clientIdInput = document.querySelector("#spotify-client-id");
    const redirectUriValue = document.querySelector("#spotify-redirect-uri");
    const trackTitle = document.querySelector("#spotify-track-title");
    const trackSubtitle = document.querySelector("#spotify-track-subtitle");
    const trackLink = document.querySelector("#spotify-open-track");
    const currentStatus = document.querySelector("#spotify-current-status");
    const recentList = document.querySelector("#spotify-recent-list");
    const messageElement = document.querySelector("#spotify-message");
    const settings = document.querySelector("#spotify-settings");
    const connectButtons = [
        document.querySelector("#spotify-connect"),
        document.querySelector("#spotify-connect-panel")
    ];
    const refreshButton = document.querySelector("#spotify-refresh");
    const saveClientIdButton = document.querySelector("#spotify-save-client-id");
    const disconnectButton = document.querySelector("#spotify-disconnect");
    let clientId = "";
    let messageKey = "idle";
    let messageDetail = "";
    let lastTrackKey = null;
    let pollingTimer = null;
    let refreshing = false;

    const messages = {
        en: {
            connected: "Spotify connected. Your listening activity is up to date.",
            idle: "Connect Spotify to load your recent tracks.",
            clientIdRequired: "Add your Spotify Client ID in setup, then connect.",
            clientIdSaved: "Client ID saved in this browser.",
            storageError: "Browser storage is unavailable; Spotify can't keep this session.",
            unsupported: "Open this page over localhost or HTTPS to connect Spotify.",
            authorizationDenied: "Spotify authorization was cancelled.",
            stateError: "The Spotify sign-in check failed. Please connect again.",
            tokenError: "Spotify sign-in failed. Check your Client ID and redirect URI.",
            noTrack: "Nothing is playing right now.",
            noRecent: "No recently played tracks were returned.",
            permissionError: "Spotify denied access. Disconnect, then reconnect and approve both permissions.",
            sessionExpired: "Your Spotify session expired. Connect again.",
            rateLimited: "Spotify rate-limited this app. Retry in {seconds} seconds.",
            loadError: "Couldn't load Spotify listening activity.",
            refresh: "Refresh",
            connect: "Connect Spotify",
            nowPlaying: "Now playing",
            connectedTitle: "Spotify listening room",
            disconnectedTitle: "Spotify not connected",
            connectHint: "Connect Spotify to see what I'm listening to.",
            waiting: "Loading your Spotify listening activity…",
            idleTitle: "Nothing playing right now",
            trackCount: "Recent listens",
            playedAt: "Played {time}"
        },
        ru: {
            connected: "Spotify подключён. Музыка и история обновлены.",
            idle: "Подключи Spotify, чтобы загрузить недавние треки.",
            clientIdRequired: "Добавь Client ID Spotify в настройках и подключись.",
            clientIdSaved: "Client ID сохранён в этом браузере.",
            storageError: "Хранилище браузера недоступно; сессию Spotify сохранить нельзя.",
            unsupported: "Открой сайт через localhost или HTTPS, чтобы подключить Spotify.",
            authorizationDenied: "Подключение Spotify отменено.",
            stateError: "Проверка входа Spotify не прошла. Подключись ещё раз.",
            tokenError: "Не удалось войти в Spotify. Проверь Client ID и redirect URI.",
            noTrack: "Сейчас ничего не играет.",
            noRecent: "Недавно прослушанных треков нет.",
            permissionError: "Spotify отказал в доступе. Отключись и подключись снова, подтвердив оба разрешения.",
            sessionExpired: "Сессия Spotify истекла. Подключись ещё раз.",
            rateLimited: "Spotify ограничил запросы. Повтори через {seconds} сек.",
            loadError: "Не удалось загрузить историю Spotify.",
            refresh: "Обновить",
            connect: "Подключить Spotify",
            nowPlaying: "Сейчас играет",
            connectedTitle: "Музыкальная комната Spotify",
            disconnectedTitle: "Spotify не подключён",
            connectHint: "Подключи Spotify, чтобы показать, что я слушаю.",
            waiting: "Загружаем музыку и историю Spotify…",
            idleTitle: "Сейчас ничего не играет",
            trackCount: "Недавно прослушано",
            playedAt: "Прослушано {time}"
        }
    };

    class SpotifyApiError extends Error {
        constructor(status, retryAfter) {
            super(`Spotify returned HTTP ${status}.`);
            this.status = status;
            this.retryAfter = retryAfter;
        }
    }

    function language() {
        return document.documentElement.lang === "ru" ? "ru" : "en";
    }

    function text(key) {
        return messages[language()][key];
    }

    function showMessage(key, detail) {
        messageKey = key;
        messageDetail = detail || "";
        let value = text(key);
        if (key === "rateLimited") {
            value = value.replace("{seconds}", messageDetail || "60");
        }
        messageElement.textContent = value;
    }

    function updateConnectionControls(connected) {
        connectButtons.forEach((button) => {
            button.textContent = connected ? text("refresh") : text("connect");
        });
        refreshButton.disabled = !connected;
        disconnectButton.hidden = !connected;
    }

    function updateLocalizedText() {
        connectButtons.forEach((button) => {
            button.textContent = readTokens() ? text("refresh") : text("connect");
        });
        refreshButton.textContent = text("refresh");
        disconnectButton.textContent = language() === "ru" ? "Отключить Spotify" : "Disconnect Spotify";
        if (messageKey) {
            showMessage(messageKey, messageDetail);
        }
        if (!readTokens()) {
            trackTitle.textContent = text("disconnectedTitle");
            trackSubtitle.textContent = text("connectHint");
            currentStatus.textContent = text("noTrack");
        } else if (lastTrackKey) {
            currentStatus.textContent = text("nowPlaying");
        } else {
            currentStatus.textContent = text("idleTitle");
        }
    }

    function readTokens() {
        try {
            const raw = window.sessionStorage.getItem(tokenStorageKey);
            if (!raw) {
                return null;
            }

            const tokens = JSON.parse(raw);
            return tokens
                && typeof tokens.accessToken === "string"
                && typeof tokens.expiresAt === "number"
                ? tokens
                : null;
        } catch (error) {
            console.error("Could not read the Spotify session.", error);
            showMessage("storageError");
            return null;
        }
    }

    function storeTokens(payload, previousRefreshToken) {
        const expiresIn = Number(payload.expires_in);
        if (typeof payload.access_token !== "string" || !Number.isFinite(expiresIn)) {
            throw new Error("Spotify returned an invalid token response.");
        }

        const tokens = {
            accessToken: payload.access_token,
            refreshToken: payload.refresh_token || previousRefreshToken || "",
            expiresAt: Date.now() + expiresIn * 1000
        };
        window.sessionStorage.setItem(tokenStorageKey, JSON.stringify(tokens));
        return tokens;
    }

    async function tokenRequest(fields) {
        const response = await fetch("https://accounts.spotify.com/api/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams(fields)
        });
        if (!response.ok) {
            throw new SpotifyApiError(response.status, response.headers.get("Retry-After"));
        }
        return response.json();
    }

    async function refreshAccessToken() {
        const tokens = readTokens();
        if (!tokens || !tokens.refreshToken) {
            throw new Error("No Spotify refresh token is available.");
        }

        const refreshed = await tokenRequest({
            client_id: clientId,
            grant_type: "refresh_token",
            refresh_token: tokens.refreshToken
        });
        return storeTokens(refreshed, tokens.refreshToken);
    }

    async function validAccessToken() {
        const tokens = readTokens();
        if (!tokens) {
            throw new Error("Spotify is not connected.");
        }
        if (tokens.expiresAt > Date.now() + 60_000) {
            return tokens.accessToken;
        }
        return (await refreshAccessToken()).accessToken;
    }

    async function spotifyGet(path, retryAfterRefresh) {
        const accessToken = await validAccessToken();
        const response = await fetch(`${apiBase}${path}`, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        if (response.status === 204) {
            return null;
        }
        if (response.status === 401 && retryAfterRefresh) {
            await refreshAccessToken();
            return spotifyGet(path, false);
        }
        if (!response.ok) {
            throw new SpotifyApiError(response.status, response.headers.get("Retry-After"));
        }
        return response.json();
    }

    function base64Url(bytes) {
        let binary = "";
        bytes.forEach((byte) => {
            binary += String.fromCharCode(byte);
        });
        return window.btoa(binary)
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/g, "");
    }

    function randomString(byteCount) {
        const bytes = new Uint8Array(byteCount);
        window.crypto.getRandomValues(bytes);
        return base64Url(bytes);
    }

    async function beginAuthorization() {
        if (window.location.protocol === "file:" || !window.crypto.subtle) {
            showMessage("unsupported");
            return;
        }

        if (!clientId) {
            settings.open = true;
            settings.scrollIntoView({ block: "center" });
            clientIdInput.focus();
            showMessage("clientIdRequired");
            return;
        }

        try {
            const verifier = randomString(64);
            const state = randomString(24);
            const challengeBytes = await window.crypto.subtle.digest(
                "SHA-256",
                new TextEncoder().encode(verifier)
            );
            const challenge = base64Url(new Uint8Array(challengeBytes));

            window.sessionStorage.setItem(verifierStorageKey, verifier);
            window.sessionStorage.setItem(stateStorageKey, state);
            window.sessionStorage.setItem(pendingClientStorageKey, clientId);

            const authorizationUrl = new URL("https://accounts.spotify.com/authorize");
            authorizationUrl.search = new URLSearchParams({
                client_id: clientId,
                response_type: "code",
                redirect_uri: redirectUri,
                state,
                scope: scopes.join(" "),
                code_challenge_method: "S256",
                code_challenge: challenge
            }).toString();
            window.location.assign(authorizationUrl);
        } catch (error) {
            console.error("Could not start Spotify authorization.", error);
            showMessage("storageError");
        }
    }

    async function handleAuthorizationCallback() {
        const parameters = new URLSearchParams(window.location.search);
        const code = parameters.get("code");
        const authorizationError = parameters.get("error");
        if (!code && !authorizationError) {
            return false;
        }

        const expectedState = window.sessionStorage.getItem(stateStorageKey);
        const verifier = window.sessionStorage.getItem(verifierStorageKey);
        const pendingClientId = window.sessionStorage.getItem(pendingClientStorageKey);
        window.sessionStorage.removeItem(stateStorageKey);
        window.sessionStorage.removeItem(verifierStorageKey);
        window.sessionStorage.removeItem(pendingClientStorageKey);
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);

        if (authorizationError) {
            showMessage("authorizationDenied");
            return true;
        }
        if (!expectedState || parameters.get("state") !== expectedState || !verifier || !pendingClientId) {
            showMessage("stateError");
            return true;
        }

        clientId = pendingClientId;
        const tokens = await tokenRequest({
            client_id: clientId,
            grant_type: "authorization_code",
            code,
            redirect_uri: redirectUri,
            code_verifier: verifier
        });
        storeTokens(tokens, "");
        return false;
    }

    function displayCurrentTrack(data) {
        const item = data && data.is_playing && data.item && data.item.type === "track"
            ? data.item
            : null;
        if (!item) {
            lastTrackKey = null;
            trackTitle.textContent = text("idleTitle");
            trackSubtitle.textContent = text("connectHint");
            currentStatus.textContent = text("noTrack");
            trackLink.hidden = true;
            return;
        }

        lastTrackKey = item.id || item.uri || item.name;
        const artists = Array.isArray(item.artists)
            ? item.artists.map((artist) => artist.name).filter(Boolean).join(", ")
            : "";
        trackTitle.textContent = item.name || text("connectedTitle");
        trackSubtitle.textContent = artists;
        currentStatus.textContent = text("nowPlaying");

        const spotifyUrl = item.external_urls && item.external_urls.spotify;
        if (typeof spotifyUrl === "string" && spotifyUrl.startsWith("https://open.spotify.com/")) {
            trackLink.href = spotifyUrl;
            trackLink.hidden = false;
        } else {
            trackLink.hidden = true;
        }
    }

    function formatPlayedAt(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) {
            return "";
        }
        const formatted = new Intl.DateTimeFormat(language() === "ru" ? "ru-RU" : "en-GB", {
            dateStyle: "medium",
            timeStyle: "short"
        }).format(date);
        return messages[language()].playedAt.replace("{time}", formatted);
    }

    function createRecentTrack(item) {
        if (!item || !item.track || item.track.type !== "track") {
            return null;
        }

        const track = item.track;
        const row = document.createElement("li");
        row.dataset.playedAt = item.played_at || "";
        const content = document.createElement("a");
        content.className = "spotify-track-row";
        content.href = track.external_urls && track.external_urls.spotify
            && track.external_urls.spotify.startsWith("https://open.spotify.com/")
            ? track.external_urls.spotify
            : "https://open.spotify.com/";
        content.target = "_blank";
        content.rel = "noopener noreferrer";

        const image = document.createElement("img");
        image.className = "spotify-track-art";
        image.alt = track.album && track.album.name ? `${track.album.name} cover` : "";
        image.loading = "lazy";
        const albumImage = track.album && Array.isArray(track.album.images)
            ? track.album.images.find((candidate) => candidate.url && candidate.url.startsWith("https://i.scdn.co/"))
            : null;
        if (albumImage) {
            image.src = albumImage.url;
        } else {
            image.hidden = true;
        }

        const info = document.createElement("span");
        info.className = "spotify-track-info";
        const name = document.createElement("span");
        name.className = "spotify-track-name";
        name.textContent = track.name || "";
        const artists = document.createElement("span");
        artists.className = "spotify-track-artist";
        artists.textContent = Array.isArray(track.artists)
            ? track.artists.map((artist) => artist.name).filter(Boolean).join(", ")
            : "";
        const playedAt = document.createElement("span");
        playedAt.className = "spotify-track-played";
        playedAt.textContent = formatPlayedAt(item.played_at);
        info.append(name, artists, playedAt);
        content.append(image, info);
        row.append(content);
        return row;
    }

    async function updateCurrentTrack() {
        const data = await spotifyGet("/me/player/currently-playing", true);
        displayCurrentTrack(data);
    }

    async function updateRecentTracks() {
        const data = await spotifyGet("/me/player/recently-played?limit=8", true);
        const items = data && Array.isArray(data.items) ? data.items : [];
        const rows = items.map(createRecentTrack).filter(Boolean);
        recentList.replaceChildren(...rows);
        return rows.length;
    }

    function handleApiError(error) {
        console.error("Spotify listening room request failed.", error);
        if (error instanceof SpotifyApiError && error.status === 401) {
            try {
                window.sessionStorage.removeItem(tokenStorageKey);
            } catch (storageError) {
                console.error("Could not clear the expired Spotify session.", storageError);
                showMessage("storageError");
                return;
            }
            updateConnectionControls(false);
            showMessage("sessionExpired");
        } else if (error instanceof SpotifyApiError && error.status === 403) {
            showMessage("permissionError");
        } else if (error instanceof SpotifyApiError && error.status === 429) {
            if (pollingTimer) {
                window.clearInterval(pollingTimer);
                pollingTimer = null;
            }
            showMessage("rateLimited", error.retryAfter || "60");
        } else {
            showMessage("loadError");
        }
    }

    async function refreshActivity() {
        if (refreshing) {
            return;
        }
        refreshing = true;
        updateConnectionControls(true);
        showMessage("waiting");
        try {
            await updateCurrentTrack();
            const trackCount = await updateRecentTracks();
            showMessage(trackCount ? "connected" : "noRecent");
            if (!pollingTimer) {
                pollingTimer = window.setInterval(async () => {
                    if (document.hidden) {
                        return;
                    }
                    const previousTrackKey = lastTrackKey;
                    try {
                        await updateCurrentTrack();
                        if (lastTrackKey !== previousTrackKey) {
                            await updateRecentTracks();
                        }
                    } catch (error) {
                        handleApiError(error);
                    }
                }, 60_000);
            }
        } catch (error) {
            handleApiError(error);
        } finally {
            refreshing = false;
            updateConnectionControls(Boolean(readTokens()));
        }
    }

    async function connectOrRefresh() {
        if (readTokens()) {
            await refreshActivity();
            return;
        }
        await beginAuthorization();
    }

    function saveClientId() {
        clientId = clientIdInput.value.trim();
        if (!clientId) {
            showMessage("clientIdRequired");
            clientIdInput.focus();
            return;
        }
        try {
            window.localStorage.setItem(clientIdStorageKey, clientId);
            showMessage("clientIdSaved");
        } catch (error) {
            console.error("Could not save the Spotify Client ID.", error);
            showMessage("storageError");
        }
    }

    function disconnectSpotify() {
        try {
            window.sessionStorage.removeItem(tokenStorageKey);
        } catch (error) {
            console.error("Could not clear the Spotify session.", error);
            showMessage("storageError");
            return;
        }
        if (pollingTimer) {
            window.clearInterval(pollingTimer);
            pollingTimer = null;
        }
        lastTrackKey = null;
        recentList.replaceChildren();
        trackTitle.textContent = text("disconnectedTitle");
        trackSubtitle.textContent = text("connectHint");
        currentStatus.textContent = text("noTrack");
        trackLink.hidden = true;
        updateConnectionControls(false);
        showMessage("idle");
    }

    function handleLanguageChange() {
        updateLocalizedText();
        if (readTokens()) {
            recentList.querySelectorAll(".spotify-track-played").forEach((played) => {
                const row = played.closest(".spotify-track-row");
                const link = row && row.closest("li");
                const timestamp = link && link.dataset.playedAt;
                if (timestamp) {
                    played.textContent = formatPlayedAt(timestamp);
                }
            });
        }
    }

    async function initialize() {
        redirectUriValue.textContent = redirectUri;
        try {
            clientId = window.localStorage.getItem(clientIdStorageKey) || "";
            clientIdInput.value = clientId;
        } catch (error) {
            console.error("Could not read the Spotify Client ID.", error);
            showMessage("storageError");
        }

        try {
            const callbackHandled = await handleAuthorizationCallback();
            if (callbackHandled) {
                return;
            }
            if (readTokens()) {
                updateConnectionControls(true);
                await refreshActivity();
            } else {
                updateConnectionControls(false);
                showMessage("idle");
            }
        } catch (error) {
            handleApiError(error);
        }
    }

    connectButtons.forEach((button) => {
        button.addEventListener("click", connectOrRefresh);
    });
    refreshButton.addEventListener("click", refreshActivity);
    saveClientIdButton.addEventListener("click", saveClientId);
    disconnectButton.addEventListener("click", disconnectSpotify);
    document.addEventListener("profilelanguagechange", handleLanguageChange);
    initialize();
})();
