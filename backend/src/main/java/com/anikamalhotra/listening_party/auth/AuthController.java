package com.anikamalhotra.listening_party.auth;

import jakarta.servlet.http.HttpSession;
import java.net.URI;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.WebUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;


@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private static final Logger log = LoggerFactory.getLogger(AuthController.class);
    private static final String STATE_KEY = "spotify_oauth_state";
    private static final String TOKENS_KEY = "spotify_tokens";
    private static final String RETURN_TO_KEY = "spotify_return_to";

    private final SpotifyAuthService authService;
    private final String frontendUrl;

    public AuthController(SpotifyAuthService authService, 
                          @Value("${app.frontend-url}") String frontendUrl) {
        this.authService = authService;
        this.frontendUrl = frontendUrl;
    }

    // Steps 1-2: create a state value, remember it, send the browser to Spotify.
    // returnTo is the frontend page to come back to afterwards (e.g. /room/abc123),
    // so a listener who opened a room link lands back in that room after logging in.
    @GetMapping("/login")
    public ResponseEntity<Void> login(@RequestParam(required = false) String returnTo,
                                      HttpSession session) {
        String state = UUID.randomUUID().toString();
        session.setAttribute(STATE_KEY, state);
        session.setAttribute(RETURN_TO_KEY, isSafeReturnPath(returnTo) ? returnTo : "/");
        return ResponseEntity.status(HttpStatus.FOUND)
                .location(URI.create(authService.buildAuthorizeUrl(state)))
                .build();
    }

    // Steps 4-7: Spotify sends the browser back here
    @GetMapping("/callback")
    public ResponseEntity<Void> callback(@RequestParam(required = false) String code,
                           @RequestParam(required = false) String state,
                           @RequestParam(required = false) String error,
                           HttpSession session) {
        Object expectedState = session.getAttribute(STATE_KEY);
        session.removeAttribute(STATE_KEY); // a state value only works once
        // The person cancelled on Spotify, or the login can't be trusted (most often: it was started
        // on a different address than PUBLIC_URL, so this browser's cookie for this address doesn't
        // have the state). Send them back to the app's home page to try again, not to an error page.
        if (error != null || expectedState == null || !expectedState.equals(state)) {
            log.warn("Spotify login didn't complete ({}); sending the browser home",
                    error != null ? "Spotify said " + error : "state didn't match; was login started on a different address than " + frontendUrl + "?");
            return ResponseEntity.status(HttpStatus.FOUND).location(URI.create(frontendUrl + "/")).build();
        }
        SpotifyTokens tokens = authService.exchangeCode(code);
        session.setAttribute(TOKENS_KEY, tokens);

        loadProfile(tokens, session);

        Object returnTo = session.getAttribute(RETURN_TO_KEY);
        session.removeAttribute(RETURN_TO_KEY);
        return ResponseEntity.status(HttpStatus.FOUND)
                .location(URI.create(frontendUrl + (returnTo != null ? returnTo : "/")))
                .build();
    }

    // Step 10: prove the token works
    @GetMapping("/me")
    public Map<String, Object> me(HttpSession session) {
        return loadProfile(getValidTokens(session), session);
    }

    // The SDK calls this, through the frontend, whenever it needs a token
    @GetMapping("/token")
    public Map<String, String> token(HttpSession session) {
        return Map.of("accessToken", getValidTokens(session).accessToken());
    }

    // Forget this browser's login (useful for testing)
    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(HttpSession session) {
        session.invalidate();
    }


    // Returns valid tokens for this browser, refreshing them first if they've expired.
    //
    // Synchronized per session: the Web Playback SDK and our own requests can ask for a token at
    // the same moment, and two refreshes racing with the same refresh token can fail (Spotify may
    // hand out a new refresh token and retire the old one).
    private SpotifyTokens getValidTokens(HttpSession session) {
        synchronized (WebUtils.getSessionMutex(session)) {
            SpotifyTokens tokens = (SpotifyTokens) session.getAttribute(TOKENS_KEY);
            if (tokens == null) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not logged in");
            }
            if (tokens.isExpired()) {
                try {
                    tokens = authService.refresh(tokens.refreshToken());
                } catch (HttpClientErrorException e) {
                    // Refresh token revoked (user removed app access, changed password, ...): start over
                    session.removeAttribute(TOKENS_KEY);
                    session.removeAttribute(SpotifyUser.SESSION_KEY);
                    throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Spotify login expired, please log in again");
                }
                session.setAttribute(TOKENS_KEY, tokens);
            }
            return tokens;
        }
    }

    // Fetches the Spotify profile and remembers who this is in the session, so rooms can
    // tell the host and each listener apart. Called at login and on every /me, which also
    // repairs sessions that logged in before the user was being saved.
    private Map<String, Object> loadProfile(SpotifyTokens tokens, HttpSession session) {
        Map<String, Object> profile;
        try {
            profile = authService.getProfile(tokens.accessToken());
        } catch (HttpClientErrorException.Forbidden e) {
            // While the Spotify app is in development mode, only allowlisted accounts can use it
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Spotify refused this account. While the app is in development mode, add this account's "
                    + "email under User Management in the Spotify Developer Dashboard, then log in again.");
        }
        String id = (String) profile.get("id");
        String name = (String) profile.get("display_name");
        session.setAttribute(SpotifyUser.SESSION_KEY, new SpotifyUser(id, name != null ? name : id));
        return profile;
    }

    // Only allow paths on our own site ("/room/abc"), never "//evil.com" or "https://evil.com",
    // otherwise anyone could craft a login link that bounces users to another site.
    private static boolean isSafeReturnPath(String path) {
        return path != null && path.startsWith("/") && !path.startsWith("//") && !path.contains("\\");
    }
}
