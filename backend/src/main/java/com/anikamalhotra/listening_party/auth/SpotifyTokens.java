package com.anikamalhotra.listening_party.auth;

import java.io.Serializable;
import java.time.Instant;

public record SpotifyTokens(String accessToken, String refreshToken, Instant expiresAt) implements Serializable {
    public boolean isExpired() {
        return Instant.now().isAfter(expiresAt.minusSeconds(60)); // refresh a minute early to be safe
    }
}