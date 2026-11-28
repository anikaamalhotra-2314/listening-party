package com.anikamalhotra.listening_party.auth;

import java.time.Instant;
import java.util.Map;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

@Service
public class SpotifyAuthService {
    private final SpotifyProperties props;
    // RestClient is a tool for the server to make HTTP reqs to other servers
    private final RestClient accounts = RestClient.create("https://accounts.spotify.com");
    private final RestClient api = RestClient.create("https://api.spotify.com/v1");

    public SpotifyAuthService(SpotifyProperties props) {
        this.props = props;
    }

    // Step 2 of the flow: the Spotify login URL to send the browser to
    public String buildAuthorizeUrl(String state) {
        return UriComponentsBuilder.fromUriString("https://accounts.spotify.com/authorize")
                .queryParam("response_type", "code")
                .queryParam("client_id", props.clientId())
                .queryParam("scope", props.scopes())
                .queryParam("redirect_uri", props.redirectUri())
                .queryParam("state", state)
                // Always show Spotify's consent screen so you can click "Not you?" and
                // switch accounts. Handy when testing host + listener on one machine.
                .queryParam("show_dialog", "true")
                .encode()
                .build()
                .toUriString();
    }

    // Step 5: trade the one-time code for tokens
    public SpotifyTokens exchangeCode(String code) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "authorization_code");
        form.add("code", code);
        form.add("redirect_uri", props.redirectUri());
        return toTokens(requestToken(form), null);
    }

    // When the access token expires: use the refresh token to get a new one
    public SpotifyTokens refresh(String refreshToken) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "refresh_token");
        form.add("refresh_token", refreshToken);
        return toTokens(requestToken(form), refreshToken);
    }

    // Step 10: the sanity check
    public Map<String, Object> getProfile(String accessToken) {
        return api.get().uri("/me")
                .headers(h -> h.setBearerAuth(accessToken))
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    private SpotifyTokenResponse requestToken(MultiValueMap<String, String> form) {
        return accounts.post().uri("/api/token")
                .headers(h -> h.setBasicAuth(props.clientId(), props.clientSecret()))
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(SpotifyTokenResponse.class);
    }

    private SpotifyTokens toTokens(SpotifyTokenResponse r, String previousRefreshToken) {
        // Spotify doesn't always send a new refresh token when you refresh; if not, keep the old one
        String refresh = r.refreshToken() != null ? r.refreshToken() : previousRefreshToken;
        return new SpotifyTokens(r.accessToken(), refresh, Instant.now().plusSeconds(r.expiresIn()));
    }
}
