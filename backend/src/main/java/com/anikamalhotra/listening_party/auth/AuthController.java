package com.anikamalhotra.listening_party.auth;

import jakarta.servlet.http.HttpSession;
import java.net.URI;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private static final String STATE_KEY = "spotify_oauth_state";
    private static final String TOKENS_KEY = "spotify_tokens";

    private final SpotifyAuthService authService;

    public AuthController(SpotifyAuthService authService) {
        this.authService = authService;
    }

    // Steps 1-2: create a state value, remember it, send the browser to Spotify
    @GetMapping("/login")
    public ResponseEntity<Void> login(HttpSession session) {
        String state = UUID.randomUUID().toString();
        session.setAttribute(STATE_KEY, state);
        return ResponseEntity.status(HttpStatus.FOUND)
                .location(URI.create(authService.buildAuthorizeUrl(state)))
                .build();
    }

    // Steps 4-7: Spotify sends the browser back here
    @GetMapping("/callback")
    public String callback(@RequestParam(required = false) String code,
                           @RequestParam(required = false) String state,
                           @RequestParam(required = false) String error,
                           HttpSession session) {
        if (error != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Spotify login failed: " + error);
        }
        Object expectedState = session.getAttribute(STATE_KEY);
        session.removeAttribute(STATE_KEY); // a state value only works once
        if (expectedState == null || !expectedState.equals(state)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid state");
        }
        session.setAttribute(TOKENS_KEY, authService.exchangeCode(code));
        return "Logged in with Spotify! Now visit /api/auth/me";
    }

    // Step 10: prove the token works
    @GetMapping("/me")
    public Map<String, Object> me(HttpSession session) {
        SpotifyTokens tokens = (SpotifyTokens) session.getAttribute(TOKENS_KEY);
        if (tokens == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not logged in");
        }
        if (tokens.isExpired()) {
            tokens = authService.refresh(tokens.refreshToken());
            session.setAttribute(TOKENS_KEY, tokens);
        }
        return authService.getProfile(tokens.accessToken());
    }
}
