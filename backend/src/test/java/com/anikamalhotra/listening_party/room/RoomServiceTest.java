package com.anikamalhotra.listening_party.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.room.dto.CreateRoomRequest;
import com.anikamalhotra.listening_party.room.dto.CreateRoomResponse;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

// The host's "create a listening party" form is checked and saved by the server
class RoomServiceTest {
    static final SpotifyUser HOST = new SpotifyUser("host-id", "Host");
    static final Track TRACK = new Track("spotify:track:4uLU6hMCjMI75M1A2tKUQC", "Song", "Artist", null, 200_000);

    RoomRepository rooms = mock(RoomRepository.class);
    ParticipantRepository participants = mock(ParticipantRepository.class);
    RoomService service = new RoomService(rooms, participants);

    @BeforeEach
    void setUp() {
        // Pretend Mongo assigns ids on save
        when(rooms.save(any(Room.class))).thenAnswer(inv -> {
            Room r = inv.getArgument(0);
            if (r.getId() == null) r.setId("room1");
            return r;
        });
        when(participants.save(any(Participant.class))).thenAnswer(inv -> {
            Participant p = inv.getArgument(0);
            p.setId("p1");
            return p;
        });
    }

    static CreateRoomRequest request(String name, String cover, List<Track> tracks) {
        return new CreateRoomRequest(name, "come listen", null, cover, tracks, 50, ChatMode.OPEN, false);
    }

    @Test
    void savesTheRoomDetails() {
        Instant later = Instant.parse("2030-01-01T20:00:00Z");
        CreateRoomResponse res = service.createRoom(HOST,
                new CreateRoomRequest("  album party  ", "come listen", later, null, List.of(TRACK), 90, ChatMode.QA, true));

        assertThat(res.room().getName()).isEqualTo("album party");
        assertThat(res.room().getDescription()).isEqualTo("come listen");
        assertThat(res.room().getStartsAt()).isEqualTo(later);
        assertThat(res.room().getTracks()).containsExactly(TRACK);
        assertThat(res.room().hasCover()).isFalse();
        assertThat(res.room().getCapacity()).isEqualTo(90);
        assertThat(res.room().getChatMode()).isEqualTo(ChatMode.QA);
        assertThat(res.room().isHideTracklist()).isTrue();
        assertThat(res.host().getRole()).isEqualTo(Role.HOST);
    }

    @Test
    void storesTheCoverAsBytes() {
        byte[] png = {1, 2, 3};
        String dataUrl = "data:image/png;base64," + Base64.getEncoder().encodeToString(png);
        Room room = service.createRoom(HOST, request("party", dataUrl, List.of())).room();

        assertThat(room.getCoverImage()).containsExactly(png);
        assertThat(room.getCoverImageType()).isEqualTo("image/png");
    }

    @Test
    void needsAName() {
        assertThatThrownBy(() -> service.createRoom(HOST, request("   ", null, List.of())))
                .hasMessageContaining("name");
        verify(rooms, never()).save(any());
    }

    @Test
    void rejectsTracksThatArentSpotifyTracks() {
        Track bad = new Track("https://example.com/song.mp3", "Song", "Artist", null, 0);
        assertThatThrownBy(() -> service.createRoom(HOST, request("party", null, List.of(bad))))
                .hasMessageContaining("Spotify track URI");
    }

    @Test
    void rejectsCoversThatArentImages() {
        String notAnImage = "data:text/html;base64," + Base64.getEncoder().encodeToString("<script>".getBytes());
        assertThatThrownBy(() -> service.createRoom(HOST, request("party", notAnImage, List.of())))
                .hasMessageContaining("Cover");
    }

    @Test
    void rejectsHugeCovers() {
        byte[] big = new byte[RoomService.MAX_COVER_BYTES + 1];
        String dataUrl = "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(big);
        assertThatThrownBy(() -> service.createRoom(HOST, request("party", dataUrl, List.of())))
                .hasMessageContaining("too big");
    }

    @Test
    void rejectsSillyCapacities() {
        CreateRoomRequest zero = new CreateRoomRequest("party", "", null, null, List.of(), 0, ChatMode.OPEN, false);
        assertThatThrownBy(() -> service.createRoom(HOST, zero)).hasMessageContaining("Capacity");
    }

    @Test
    void fullRoomsTurnAwayNewListeners() {
        Room room = new Room();
        room.setId("room1");
        room.setCapacity(2);
        when(rooms.findById("room1")).thenReturn(Optional.of(room));
        when(participants.findByRoomIdAndSpotifyUserId(any(), any())).thenReturn(Optional.empty());
        when(participants.countByRoomIdAndRole("room1", Role.LISTENER)).thenReturn(2L);

        assertThatThrownBy(() -> service.joinRoom("room1", new SpotifyUser("new", "New")))
                .hasMessageContaining("full");
    }

    @Test
    void listenersAlreadyInAFullRoomCanComeBack() {
        Room room = new Room();
        room.setId("room1");
        room.setCapacity(2);
        Participant existing = new Participant();
        existing.setRole(Role.LISTENER);
        when(rooms.findById("room1")).thenReturn(Optional.of(room));
        when(participants.findByRoomIdAndSpotifyUserId("room1", "back")).thenReturn(Optional.of(existing));
        when(participants.countByRoomIdAndRole("room1", Role.LISTENER)).thenReturn(2L);

        assertThat(service.joinRoom("room1", new SpotifyUser("back", "Back"))).isSameAs(existing);
    }

    @Test
    void onlyTheHostCanChangeTheSetlist() {
        Room room = new Room();
        room.setId("room1");
        when(rooms.findById("room1")).thenReturn(Optional.of(room));
        Participant host = new Participant();
        host.setRole(Role.HOST);
        Participant listener = new Participant();
        listener.setRole(Role.LISTENER);
        when(participants.findByRoomIdAndSpotifyUserId("room1", HOST.id())).thenReturn(Optional.of(host));
        when(participants.findByRoomIdAndSpotifyUserId("room1", "listener")).thenReturn(Optional.of(listener));

        assertThat(service.updateTracks("room1", HOST, List.of(TRACK)).getTracks()).containsExactly(TRACK);
        assertThatThrownBy(() -> service.updateTracks("room1", new SpotifyUser("listener", "L"), List.of()))
                .hasMessageContaining("Only the host");
    }

    @Test
    void anyoneWithTheLinkCanPreviewTheParty() {
        Room room = new Room();
        room.setId("room1");
        room.setName("album party");
        room.setCapacity(50);
        when(rooms.findById("room1")).thenReturn(Optional.of(room));
        Participant host = new Participant();
        host.setRole(Role.HOST);
        host.setDisplayName("Rosie");
        host.setSpotifyUserId(HOST.id());
        Participant listener = new Participant();
        listener.setRole(Role.LISTENER);
        listener.setSpotifyUserId("someone");
        when(participants.findByRoomId("room1")).thenReturn(List.of(host, listener));

        var loggedOut = service.getPreview("room1", null);
        assertThat(loggedOut.name()).isEqualTo("album party");
        assertThat(loggedOut.hostName()).isEqualTo("Rosie");
        assertThat(loggedOut.listenerCount()).isEqualTo(1);
        assertThat(loggedOut.yourRole()).isNull();

        assertThat(service.getPreview("room1", HOST).yourRole()).isEqualTo(Role.HOST);
        assertThat(service.getPreview("room1", new SpotifyUser("new", "New")).yourRole()).isNull();
    }

    @Test
    void goodbyeNotesAreTrimmedAndLimited() {
        Room room = new Room();
        room.setId("room1");
        when(rooms.findById("room1")).thenReturn(Optional.of(room));

        service.setClosingNote("room1", "  see you next time  ");
        assertThat(room.getClosingNote()).isEqualTo("see you next time");
        assertThatThrownBy(() -> service.setClosingNote("room1", "x".repeat(281))).hasMessageContaining("too long");
    }

    @Test
    void theHostCanOpenTheRoomOnlyAtShowtime() {
        Room room = new Room();
        room.setId("room1");
        room.setStartsAt(Instant.now().plusSeconds(3600));
        when(rooms.findById("room1")).thenReturn(Optional.of(room));
        Participant host = new Participant();
        host.setRole(Role.HOST);
        Participant listener = new Participant();
        listener.setRole(Role.LISTENER);
        when(participants.findByRoomIdAndSpotifyUserId("room1", HOST.id())).thenReturn(Optional.of(host));
        when(participants.findByRoomIdAndSpotifyUserId("room1", "listener")).thenReturn(Optional.of(listener));

        assertThatThrownBy(() -> service.openRoom("room1", HOST)).hasMessageContaining("showtime");
        assertThat(room.getOpenedAt()).isNull();

        room.setStartsAt(Instant.now().minusSeconds(1));
        assertThatThrownBy(() -> service.openRoom("room1", new SpotifyUser("listener", "L")))
                .hasMessageContaining("Only the host");
        service.openRoom("room1", HOST);
        assertThat(room.getOpenedAt()).isNotNull();
    }

    @Test
    void aHiddenTracklistIsntSentToListenersUntilThePartyEnds() {
        Room room = new Room();
        room.setId("room1");
        room.setTracks(new java.util.ArrayList<>(List.of(TRACK)));
        room.setHideTracklist(true);
        Participant host = new Participant();
        host.setRole(Role.HOST);
        host.setSpotifyUserId(HOST.id());
        Participant listener = new Participant();
        listener.setRole(Role.LISTENER);
        listener.setSpotifyUserId("listener");
        SpotifyUser listenerUser = new SpotifyUser("listener", "L");
        when(participants.findByRoomIdAndSpotifyUserId("room1", HOST.id())).thenReturn(Optional.of(host));
        when(participants.findByRoomIdAndSpotifyUserId("room1", "listener")).thenReturn(Optional.of(listener));
        when(participants.findByRoomId("room1")).thenReturn(List.of(host, listener));

        // a fresh copy each time, like Mongo would give
        when(rooms.findById("room1")).thenAnswer(inv -> {
            Room copy = new Room();
            copy.setId("room1");
            copy.setTracks(new java.util.ArrayList<>(room.getTracks()));
            copy.setHideTracklist(room.isHideTracklist());
            copy.setEndedAt(room.getEndedAt());
            return Optional.of(copy);
        });

        assertThat(service.getRoom("room1", listenerUser).room().getTracks()).isEmpty();
        assertThat(service.getRoom("room1", HOST).room().getTracks()).containsExactly(TRACK);
        var preview = service.getPreview("room1", null);
        assertThat(preview.tracks()).isEmpty();
        assertThat(preview.trackCount()).isEqualTo(1);

        room.setEndedAt(Instant.now());
        assertThat(service.getPreview("room1", listenerUser).tracks()).containsExactly(TRACK);
    }
}
