package com.anikamalhotra.listening_party.livekit;

import org.springframework.boot.context.properties.ConfigurationProperties;

// livekit.url / livekit.api-key / livekit.api-secret from application.properties
@ConfigurationProperties(prefix = "livekit")
public record LiveKitProperties(String url, String apiKey, String apiSecret) {
    public boolean isConfigured() {
        return url != null && !url.isBlank() && apiKey != null && !apiKey.isBlank()
                && apiSecret != null && !apiSecret.isBlank();
    }
}
