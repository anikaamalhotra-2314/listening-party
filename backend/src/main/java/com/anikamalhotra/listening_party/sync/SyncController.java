package com.anikamalhotra.listening_party.sync;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.messaging.simp.annotation.SubscribeMapping;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ResponseBody;

@Controller
public class SyncController {
    private static final Logger log = LoggerFactory.getLogger(SyncController.class);

    private final PlaybackService playbackService;
    private final RoomLifecycleService lifecycle;

    public SyncController(PlaybackService playbackService, RoomLifecycleService lifecycle) {
        this.playbackService = playbackService;
        this.lifecycle = lifecycle;
    }

    // Host presses play/pause/seek → update the room → broadcast the new state to everyone in it
    @MessageMapping("/rooms/{roomId}/control")
    @SendTo("/topic/rooms/{roomId}/sync")
    public SyncMessage control(@DestinationVariable String roomId, ControlMessage msg,
                               SimpMessageHeaderAccessor headers) {
        return playbackService.applyControl(roomId, SpotifyUser.require(headers.getSessionAttributes()), msg);
    }

    // Subscribing to /app/rooms/{id}/state returns the current state once, straight to
    // the subscriber. This is how someone who joins mid-song catches up.
    @SubscribeMapping("/rooms/{roomId}/state")
    public SyncMessage state(@DestinationVariable String roomId) {
        return playbackService.currentState(roomId);
    }

    // Same idea for room status (host away? party over?)
    @SubscribeMapping("/rooms/{roomId}/status")
    public RoomStatusMessage status(@DestinationVariable String roomId) {
        return lifecycle.status(roomId);
    }

    // Plain HTTP: lets the browser work out how far its clock is from the server's,
    // so "position Y as of server time Z" means the same thing on every machine.
    @GetMapping("/api/time")
    @ResponseBody
    public Map<String, Long> time() {
        return Map.of("serverTimeMs", System.currentTimeMillis());
    }

    // Bad messages (non-host sending controls, unknown room) shouldn't crash anything; just log them
    @MessageExceptionHandler
    public void handleError(Exception e) {
        log.warn("Rejected WebSocket message: {}", e.getMessage());
    }
}
