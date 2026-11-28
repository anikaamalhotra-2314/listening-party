package com.anikamalhotra.listening_party.livekit;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

// A LiveKit access token is a JWT (header.payload.signature) signed with your API secret.
// The "video" claim is the permission slip: which LiveKit room you may join, and whether
// you may publish (send your camera/mic) or only subscribe (watch/listen).
// LiveKit's server checks the signature, so the browser can't edit its own permissions.
@Service
public class LiveKitTokenService {
    static final Duration TTL = Duration.ofHours(6);

    private final LiveKitProperties props;
    private final ObjectMapper json = new ObjectMapper();

    public LiveKitTokenService(LiveKitProperties props) {
        this.props = props;
    }

    public String createToken(String liveKitRoom, String identity, String name, boolean canPublish) {
        Instant now = Instant.now();

        Map<String, Object> video = new LinkedHashMap<>();
        video.put("room", liveKitRoom);
        video.put("roomJoin", true);
        video.put("canSubscribe", true);
        video.put("canPublish", canPublish);
        video.put("canPublishData", false);

        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("iss", props.apiKey());   // which API key signed this
        claims.put("sub", identity);         // who you are inside LiveKit
        claims.put("name", name);
        claims.put("nbf", now.getEpochSecond());
        claims.put("exp", now.plus(TTL).getEpochSecond());
        claims.put("video", video);

        String header = base64Url(json.writeValueAsBytes(Map.of("alg", "HS256", "typ", "JWT")));
        String payload = base64Url(json.writeValueAsBytes(claims));
        String signature = base64Url(hmacSha256(header + "." + payload));
        return header + "." + payload + "." + signature;
    }

    private byte[] hmacSha256(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(props.apiSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String base64Url(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
