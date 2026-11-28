package com.anikamalhotra.listening_party.room;

import com.anikamalhotra.listening_party.chat.ChatMessageRepository;
import com.anikamalhotra.listening_party.sync.HostPresenceService;
import com.anikamalhotra.listening_party.sync.RoomLifecycleService;
import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

// Runs every 10 minutes:
//   1. Ends rooms nobody has touched in a long time and whose host isn't connected
//      (catches rooms abandoned across a server restart, when the in-memory host timers were lost).
//   2. Deletes rooms that ended a while ago, along with their participants and chat.
//      Ended rooms are kept for a day first, so an old invite link says "party's over" instead of "not found".
@Component
public class RoomCleanupJob {
    private static final Logger log = LoggerFactory.getLogger(RoomCleanupJob.class);
    static final Duration IDLE_BEFORE_ENDING = Duration.ofHours(12);
    static final Duration KEEP_ENDED_FOR = Duration.ofDays(1);

    private final RoomRepository roomRepository;
    private final ParticipantRepository participantRepository;
    private final ChatMessageRepository chatRepository;
    private final RoomLifecycleService lifecycle;
    private final HostPresenceService presence;

    public RoomCleanupJob(RoomRepository roomRepository, ParticipantRepository participantRepository,
                          ChatMessageRepository chatRepository, RoomLifecycleService lifecycle,
                          HostPresenceService presence) {
        this.roomRepository = roomRepository;
        this.participantRepository = participantRepository;
        this.chatRepository = chatRepository;
        this.lifecycle = lifecycle;
        this.presence = presence;
    }

    @Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT10M")
    public void cleanUp() {
        Instant now = Instant.now();

        for (Room room : roomRepository.findByEndedAtIsNullAndLastUpdatedAtBefore(now.minus(IDLE_BEFORE_ENDING))) {
            // A party scheduled for later hasn't been "idle" yet; leave it alone until it's due
            boolean scheduledForLater = room.getStartsAt() != null
                    && room.getStartsAt().isAfter(now.minus(IDLE_BEFORE_ENDING));
            if (!scheduledForLater && !presence.isHostConnected(room.getId())) lifecycle.endRoom(room.getId());
        }

        for (Room room : roomRepository.findByEndedAtBefore(now.minus(KEEP_ENDED_FOR))) {
            log.info("Deleting ended room {}", room.getId());
            chatRepository.deleteByRoomId(room.getId());
            participantRepository.deleteByRoomId(room.getId());
            roomRepository.delete(room);
        }
    }
}
