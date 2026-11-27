package com.anikamalhotra.listening_party.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

// takes every spotify setting and fills in the matching record field 
@ConfigurationProperties(prefix = "spotify")
public record SpotifyProperties(String clientId, String clientSecret, String redirectUri, String scopes) {}
