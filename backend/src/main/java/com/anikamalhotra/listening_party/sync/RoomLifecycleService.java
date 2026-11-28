package com.anikamalhotra.listening_party.sync;

import com.anikamalhotra.listening_party.room.RoomRepository;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

// Room-level events that the server itself triggers (not the host's buttons), and the
// broadcasts that tell everyone about them.
@Service
public class RoomLifecycleService {
    private static final Logger log = LoggerFactory.getLogger(RoomLifecycleService.class);

    private final PlaybackService playbackService;
    private final RoomRepository roomRepository;
    private final SimpMessagingTemplate messaging;

    // Rooms whose host is currently away. In memory on purpose: after a server restart
    // nobody is connected anyway, and the cleanup job ends rooms left abandoned.
    private final Set<String> hostAwayRooms = ConcurrentHashMap.newKeySet();

    public RoomLifecycleService(PlaybackService playbackService, RoomRepository roomRepository,
                                SimpMessagingTemplate messaging) {
        this.playbackService = playbackService;
        this.roomRepository = roomRepository;
        this.messaging = messaging;
    }

    public void hostAway(String roomId) {
        log.info("Host left room {}; pausing", roomId);
        hostAwayRooms.add(roomId);
        playbackService.pauseRoom(roomId).ifPresent(sync -> broadcastSync(roomId, sync));
        broadcastStatus(roomId);
    }

    public void hostBack(String roomId) {
        if (hostAwayRooms.remove(roomId)) {
            log.info("Host is back in room {}", roomId);
            broadcastStatus(roomId);
        }
    }

    public void endRoom(String roomId) {
        playbackService.endRoom(roomId).ifPresent(sync -> {
            log.info("Room {} ended", roomId);
            hostAwayRooms.remove(roomId);
            broadcastSync(roomId, sync);
            broadcastStatus(roomId);
        });
    }

    public RoomStatusMessage status(String roomId) {
        var room = roomRepository.findById(roomId);
        boolean ended = room.map(r -> r.getEndedAt() != null).orElse(true);
        boolean opened = room.map(r -> r.getOpenedAt() != null).orElse(false);
        return new RoomStatusMessage(hostAwayRooms.contains(roomId), ended, opened);
    }

    // Tell everyone in the room that something changed (e.g. the host opened the room)
    public void announceStatus(String roomId) {
        broadcastStatus(roomId);
    }

    private void broadcastSync(String roomId, SyncMessage sync) {
        messaging.convertAndSend("/topic/rooms/" + roomId + "/sync", sync);
    }

    private void broadcastStatus(String roomId) {
        messaging.convertAndSend("/topic/rooms/" + roomId + "/status", status(roomId));
    }
}
