package com.anikamalhotra.listening_party.sync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.room.Participant;
import com.anikamalhotra.listening_party.room.ParticipantRepository;
import com.anikamalhotra.listening_party.room.Role;
import com.anikamalhotra.listening_party.room.Room;
import com.anikamalhotra.listening_party.room.RoomRepository;
import com.anikamalhotra.listening_party.sync.ControlMessage.Action;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

// Phase 7: the server, not the UI, decides who controls playback
class PlaybackServiceTest {
    static final String ROOM = "room1";
    static final SpotifyUser HOST = new SpotifyUser("host-id", "Host");
    static final SpotifyUser LISTENER = new SpotifyUser("listener-id", "Listener");
    static final SpotifyUser STRANGER = new SpotifyUser("stranger-id", "Stranger");
    static final String TRACK = "spotify:track:4uLU6hMCjMI75M1A2tKUQC";

    RoomRepository rooms = mock(RoomRepository.class);
    ParticipantRepository participants = mock(ParticipantRepository.class);
    PlaybackService service = new PlaybackService(rooms, participants);
    Room room = new Room();

    @BeforeEach
    void setUp() {
        room.setId(ROOM);
        room.setLastUpdatedAt(Instant.now());
        when(rooms.findById(ROOM)).thenReturn(Optional.of(room));
        when(participants.findByRoomIdAndSpotifyUserId(ROOM, HOST.id())).thenReturn(Optional.of(participant(Role.HOST)));
        when(participants.findByRoomIdAndSpotifyUserId(ROOM, LISTENER.id())).thenReturn(Optional.of(participant(Role.LISTENER)));
        when(participants.findByRoomIdAndSpotifyUserId(ROOM, STRANGER.id())).thenReturn(Optional.empty());
    }

    @Test
    void hostCanPlay() {
        SyncMessage sync = service.applyControl(ROOM, HOST, new ControlMessage(Action.PLAY, TRACK, 0L));
        assertThat(sync.trackUri()).isEqualTo(TRACK);
        assertThat(sync.playing()).isTrue();
        verify(rooms).save(room);
    }

    @Test
    void scheduledPartiesCantStartBeforeShowtime() {
        room.setStartsAt(Instant.now().plusSeconds(3600));
        assertThatThrownBy(() -> service.applyControl(ROOM, HOST, new ControlMessage(Action.PLAY, TRACK, 0L)))
                .hasMessageContaining("hasn't started");

        room.setStartsAt(Instant.now().minusSeconds(1));
        assertThat(service.applyControl(ROOM, HOST, new ControlMessage(Action.PLAY, TRACK, 0L)).playing()).isTrue();
    }

    @Test
    void remembersWhenTheMusicFirstStarted() {
        assertThat(room.getFirstPlayedAt()).isNull();
        service.applyControl(ROOM, HOST, new ControlMessage(Action.PLAY, TRACK, 0L));
        Instant first = room.getFirstPlayedAt();
        assertThat(first).isNotNull();
        assertThat(room.getOpenedAt()).isNotNull(); // playing music opens the room too
        service.applyControl(ROOM, HOST, new ControlMessage(Action.PAUSE, null, null));
        service.applyControl(ROOM, HOST, new ControlMessage(Action.PLAY, null, null));
        assertThat(room.getFirstPlayedAt()).isEqualTo(first);
    }

    @Test
    void listenerCannotControlPlayback() {
        for (Action action : Action.values()) {
            assertThatThrownBy(() -> service.applyControl(ROOM, LISTENER, new ControlMessage(action, TRACK, 0L)))
                    .hasMessageContaining("Only the host");
        }
        verify(rooms, never()).save(any());
    }

    @Test
    void someoneNotInTheRoomCannotControlPlayback() {
        assertThatThrownBy(() -> service.applyControl(ROOM, STRANGER, new ControlMessage(Action.PLAY, TRACK, 0L)))
                .hasMessageContaining("Only the host");
        verify(rooms, never()).save(any());
    }

    @Test
    void hostCannotControlAnEndedRoom() {
        room.setEndedAt(Instant.now());
        assertThatThrownBy(() -> service.applyControl(ROOM, HOST, new ControlMessage(Action.PLAY, TRACK, 0L)))
                .hasMessageContaining("ended");
    }

    @Test
    void pauseRecordsHowFarTheSongGot() {
        room.setCurrentTrackUri(TRACK);
        room.setPlaying(true);
        room.setCurrentPositionMs(10_000);
        room.setLastUpdatedAt(Instant.now().minusSeconds(5));

        SyncMessage sync = service.applyControl(ROOM, HOST, new ControlMessage(Action.PAUSE, null, null));

        assertThat(sync.playing()).isFalse();
        assertThat(sync.positionMs()).isBetween(15_000L, 16_000L);
    }

    private static Participant participant(Role role) {
        Participant p = new Participant();
        p.setRoomId(ROOM);
        p.setRole(role);
        return p;
    }
}
