package com.anikamalhotra.listening_party.sync;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.room.ParticipantRepository;
import com.anikamalhotra.listening_party.room.Role;
import com.anikamalhotra.listening_party.room.Room;
import com.anikamalhotra.listening_party.room.RoomRepository;
import java.time.Instant;
import java.util.Optional;
import org.springframework.stereotype.Service;

// The room's playback state lives in Mongo on the Room document. This service is the
// only place that changes it, and it turns the stored state into SyncMessages.
@Service
public class PlaybackService {
    private final RoomRepository roomRepository;
    private final ParticipantRepository participantRepository;

    public PlaybackService(RoomRepository roomRepository, ParticipantRepository participantRepository) {
        this.roomRepository = roomRepository;
        this.participantRepository = participantRepository;
    }

    // A control message from a user. This is the permission check that matters: the frontend
    // hiding buttons is just UX, anyone can open the console and send messages by hand.
    static final long SHOWTIME_GRACE_MS = 2000;

    public SyncMessage applyControl(String roomId, SpotifyUser user, ControlMessage msg) {
        Room room = findRoom(roomId);
        boolean isHost = participantRepository.findByRoomIdAndSpotifyUserId(roomId, user.id())
                .map(p -> p.getRole() == Role.HOST)
                .orElse(false);
        if (!isHost) {
            throw new IllegalStateException("Only the host can control playback (user " + user.id() + ")");
        }
        if (room.getEndedAt() != null) {
            throw new IllegalStateException("This party has ended");
        }
        if (msg == null || msg.action() == null) {
            throw new IllegalArgumentException("Missing action");
        }

        long now = System.currentTimeMillis();
        long positionNow = currentPosition(room, now);

        switch (msg.action()) {
            case PLAY -> {
                // Scheduled parties can't start early (a couple of seconds' grace for clock differences)
                if (room.getStartsAt() != null && room.getStartsAt().toEpochMilli() > now + SHOWTIME_GRACE_MS) {
                    throw new IllegalStateException("The party hasn't started yet: playback unlocks at showtime");
                }
                if (msg.trackUri() != null) {
                    if (!msg.trackUri().matches("spotify:track:[A-Za-z0-9]+")) {
                        throw new IllegalArgumentException("Not a Spotify track URI: " + msg.trackUri());
                    }
                    room.setCurrentTrackUri(msg.trackUri());
                    room.setCurrentPositionMs(msg.positionMs() != null ? Math.max(0, msg.positionMs()) : 0);
                } else {
                    if (room.getCurrentTrackUri() == null) {
                        throw new IllegalStateException("Nothing to resume: pick a track first");
                    }
                    room.setCurrentPositionMs(positionNow);
                }
                room.setPlaying(true);
                if (room.getFirstPlayedAt() == null) room.setFirstPlayedAt(Instant.ofEpochMilli(now));
                if (room.getOpenedAt() == null) room.setOpenedAt(Instant.ofEpochMilli(now)); // music opens the room too
            }
            case PAUSE -> {
                room.setCurrentPositionMs(positionNow);
                room.setPlaying(false);
            }
            case SEEK -> room.setCurrentPositionMs(Math.max(0, msg.positionMs() != null ? msg.positionMs() : 0));
        }

        return save(room, now);
    }

    // Pause on the server's own initiative (e.g. the host disconnected). Empty if there's nothing to pause.
    public Optional<SyncMessage> pauseRoom(String roomId) {
        return roomRepository.findById(roomId)
                .filter(room -> room.getEndedAt() == null && room.isPlaying())
                .map(room -> {
                    long now = System.currentTimeMillis();
                    room.setCurrentPositionMs(currentPosition(room, now));
                    room.setPlaying(false);
                    return save(room, now);
                });
    }

    // Stop playback and mark the room as over. Empty if it was already over (or doesn't exist).
    public Optional<SyncMessage> endRoom(String roomId) {
        return roomRepository.findById(roomId)
                .filter(room -> room.getEndedAt() == null)
                .map(room -> {
                    long now = System.currentTimeMillis();
                    room.setCurrentPositionMs(currentPosition(room, now));
                    room.setPlaying(false);
                    room.setEndedAt(Instant.ofEpochMilli(now));
                    return save(room, now);
                });
    }

    // The current state, for someone who just connected
    public SyncMessage currentState(String roomId) {
        return toSync(findRoom(roomId));
    }

    private SyncMessage save(Room room, long now) {
        room.setLastUpdatedAt(Instant.ofEpochMilli(now));
        roomRepository.save(room);
        return toSync(room);
    }

    private SyncMessage toSync(Room room) {
        long updatedAt = room.getLastUpdatedAt() != null ? room.getLastUpdatedAt().toEpochMilli() : System.currentTimeMillis();
        return new SyncMessage(room.getCurrentTrackUri(), room.getCurrentPositionMs(), room.isPlaying(), updatedAt);
    }

    // Where the song is right now: the stored position, plus however long it's been playing since
    private long currentPosition(Room room, long now) {
        if (!room.isPlaying() || room.getLastUpdatedAt() == null) return room.getCurrentPositionMs();
        return room.getCurrentPositionMs() + (now - room.getLastUpdatedAt().toEpochMilli());
    }

    private Room findRoom(String roomId) {
        return roomRepository.findById(roomId)
                .orElseThrow(() -> new IllegalArgumentException("Room not found: " + roomId));
    }
}
