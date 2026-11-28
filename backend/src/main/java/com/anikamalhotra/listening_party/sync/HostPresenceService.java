package com.anikamalhotra.listening_party.sync;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.room.ParticipantRepository;
import com.anikamalhotra.listening_party.room.Role;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;
import org.springframework.web.socket.messaging.SessionSubscribeEvent;

// Notices when a room's host disconnects (closed tab, lost wifi, laptop asleep):
//   - after a short grace period, pause the room (a page refresh reconnects well within it)
//   - if they're still gone much later, end the room
// If the host comes back in time, both are cancelled.
@Service
public class HostPresenceService {
    static final Duration PAUSE_AFTER = Duration.ofSeconds(15);
    static final Duration END_AFTER = Duration.ofMinutes(30);
    private static final Pattern SYNC_TOPIC = Pattern.compile("^/topic/rooms/([A-Za-z0-9]+)/sync$");

    private final ParticipantRepository participantRepository;
    private final RoomLifecycleService lifecycle;
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor();

    // WebSocket session id → room id, for every connected host tab
    private final Map<String, String> hostSessions = new ConcurrentHashMap<>();
    // room id → timers waiting to pause/end it
    private final Map<String, List<ScheduledFuture<?>>> pending = new ConcurrentHashMap<>();

    public HostPresenceService(ParticipantRepository participantRepository, RoomLifecycleService lifecycle) {
        this.participantRepository = participantRepository;
        this.lifecycle = lifecycle;
    }

    // Everyone subscribes to their room's sync topic on connect, so that's when we learn a host is here
    @EventListener
    public void onSubscribe(SessionSubscribeEvent event) {
        SimpMessageHeaderAccessor headers = SimpMessageHeaderAccessor.wrap(event.getMessage());
        Matcher m = SYNC_TOPIC.matcher(String.valueOf(headers.getDestination()));
        if (!m.matches() || headers.getSessionAttributes() == null) return;
        String roomId = m.group(1);

        SpotifyUser user = (SpotifyUser) headers.getSessionAttributes().get(SpotifyUser.SESSION_KEY);
        boolean isHost = user != null && participantRepository.findByRoomIdAndSpotifyUserId(roomId, user.id())
                .map(p -> p.getRole() == Role.HOST).orElse(false);
        if (!isHost) return;

        hostSessions.put(headers.getSessionId(), roomId);
        cancelPending(roomId);
        lifecycle.hostBack(roomId);
    }

    @EventListener
    public void onDisconnect(SessionDisconnectEvent event) {
        String roomId = hostSessions.remove(event.getSessionId());
        if (roomId == null || isHostConnected(roomId)) return; // not a host, or they still have another tab open

        cancelPending(roomId);
        pending.put(roomId, List.of(
                scheduler.schedule(() -> lifecycle.hostAway(roomId), PAUSE_AFTER.toMillis(), TimeUnit.MILLISECONDS),
                scheduler.schedule(() -> lifecycle.endRoom(roomId), END_AFTER.toMillis(), TimeUnit.MILLISECONDS)));
    }

    public boolean isHostConnected(String roomId) {
        return hostSessions.containsValue(roomId);
    }

    private void cancelPending(String roomId) {
        List<ScheduledFuture<?>> timers = pending.remove(roomId);
        if (timers != null) timers.forEach(t -> t.cancel(false));
    }

    @PreDestroy
    void shutdown() {
        scheduler.shutdownNow();
    }
}
