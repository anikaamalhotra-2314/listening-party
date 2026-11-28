package com.anikamalhotra.listening_party.auth;

import jakarta.servlet.http.HttpSession;
import java.io.Serializable;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

// Who is logged in on this browser. Saved in the session at login so other
// controllers (like rooms) can tell users apart without calling Spotify every time.
public record SpotifyUser(String id, String displayName) implements Serializable {
    public static final String SESSION_KEY = "spotify_user";

    // Returns the logged-in user, or responds to the client with 401 Not Logged In.
    public static SpotifyUser require(HttpSession session) {
        SpotifyUser user = (SpotifyUser) session.getAttribute(SESSION_KEY);
        if (user == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not logged in");
        }
        return user;
    }

    // Same thing for WebSocket messages, whose session attributes were copied from the
    // HTTP session when the socket connected (see WebSocketConfig).
    public static SpotifyUser require(Map<String, Object> wsSessionAttributes) {
        SpotifyUser user = wsSessionAttributes != null ? (SpotifyUser) wsSessionAttributes.get(SESSION_KEY) : null;
        if (user == null) throw new IllegalStateException("Not logged in");
        return user;
    }
}
