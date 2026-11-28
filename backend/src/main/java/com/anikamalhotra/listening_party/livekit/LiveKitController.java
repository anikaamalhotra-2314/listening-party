package com.anikamalhotra.listening_party.livekit;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.room.Participant;
import com.anikamalhotra.listening_party.room.Role;
import com.anikamalhotra.listening_party.room.RoomService;
import jakarta.servlet.http.HttpSession;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class LiveKitController {
    private final LiveKitProperties props;
    private final LiveKitTokenService tokens;
    private final RoomService roomService;

    public LiveKitController(LiveKitProperties props, LiveKitTokenService tokens, RoomService roomService) {
        this.props = props;
        this.tokens = tokens;
        this.roomService = roomService;
    }

    public record LiveKitJoinInfo(String url, String token, boolean canPublish) {}

    // The host gets publish + subscribe (camera + mic out, everything in);
    // listeners get subscribe-only (they watch and listen).
    @GetMapping("/api/rooms/{roomId}/livekit")
    public LiveKitJoinInfo join(@PathVariable String roomId, HttpSession session) {
        if (!props.isConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Live video isn't set up on this server");
        }
        SpotifyUser user = SpotifyUser.require(session);
        Participant me = roomService.requireParticipant(roomId, user);
        boolean isHost = me.getRole() == Role.HOST;

        String token = tokens.createToken("listening-party-" + roomId, user.id(), user.displayName(), isHost);
        return new LiveKitJoinInfo(props.url(), token, isHost);
    }
}
