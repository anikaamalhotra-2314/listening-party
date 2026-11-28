package com.anikamalhotra.listening_party.livekit;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class LiveKitTokenServiceTest {
    LiveKitTokenService service = new LiveKitTokenService(new LiveKitProperties("ws://x", "devkey", "secret"));

    @Test
    void hostMayPublishListenerMayOnlySubscribe() throws Exception {
        assertThat(videoGrant(service.createToken("lp-room1", "host-id", "Host", true)))
                .containsEntry("room", "lp-room1").containsEntry("roomJoin", true)
                .containsEntry("canPublish", true).containsEntry("canSubscribe", true);
        assertThat(videoGrant(service.createToken("lp-room1", "listener-id", "Listener", false)))
                .containsEntry("canPublish", false).containsEntry("canSubscribe", true);
    }

    @Test
    void signatureIsValidHs256WithTheApiSecret() throws Exception {
        String[] parts = service.createToken("lp-room1", "host-id", "Host", true).split("\\.");
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec("secret".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String expected = Base64.getUrlEncoder().withoutPadding()
                .encodeToString(mac.doFinal((parts[0] + "." + parts[1]).getBytes(StandardCharsets.UTF_8)));
        assertThat(parts[2]).isEqualTo(expected);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> videoGrant(String jwt) {
        Map<String, Object> claims = new ObjectMapper().readValue(Base64.getUrlDecoder().decode(jwt.split("\\.")[1]), Map.class);
        assertThat(claims).containsKeys("iss", "sub", "exp", "nbf");
        return (Map<String, Object>) claims.get("video");
    }
}
