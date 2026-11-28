package com.anikamalhotra.listening_party.room;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.room.dto.CreateRoomRequest;
import com.anikamalhotra.listening_party.room.dto.CreateRoomResponse;
import com.anikamalhotra.listening_party.room.dto.RoomDetails;
import com.anikamalhotra.listening_party.room.dto.RoomPreview;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class RoomService {
    static final int MAX_NAME = 80;
    static final int MAX_DESCRIPTION = 500;
    static final int MAX_TRACKS = 200;
    static final int MAX_CAPACITY = 500;
    static final int MAX_CLOSING_NOTE = 280;
    static final int MAX_COVER_BYTES = 1_000_000; // the frontend shrinks covers well under this
    private static final Pattern TRACK_URI = Pattern.compile("spotify:track:[A-Za-z0-9]+");
    private static final Pattern COVER_DATA_URL =
            Pattern.compile("data:(image/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)");

    private final RoomRepository roomRepository;
    private final ParticipantRepository participantRepository;

    public RoomService(RoomRepository roomRepository, ParticipantRepository participantRepository) {
        this.roomRepository = roomRepository;
        this.participantRepository = participantRepository;
    }

    public CreateRoomResponse createRoom(SpotifyUser user, CreateRoomRequest request) {
        // 1. Check what the host typed, then save the room first so Mongo assigns it an id.
        Room room = new Room();
        applyDetails(room, request);
        room.setCurrentPositionMs(0);
        room.setLastUpdatedAt(Instant.now());
        room = roomRepository.save(room);

        // 2. Create the host participant pointing at that room.
        Participant host = new Participant();
        host.setRoomId(room.getId());
        host.setSpotifyUserId(user.id());
        host.setDisplayName(user.displayName());
        host.setRole(Role.HOST);
        host = participantRepository.save(host);

        // 3. Now that the host has an id, record it on the room (save with an id = update).
        room.setHostId(host.getId());
        room = roomRepository.save(room);

        return new CreateRoomResponse(room, host);
    }

    // Copies the host's form into the room, or responds 400 Bad Request if something's off
    private static void applyDetails(Room room, CreateRoomRequest request) {
        if (request == null) throw badRequest("Missing room details");

        String name = request.name() == null ? "" : request.name().strip();
        if (name.isEmpty()) throw badRequest("Give your room a name");
        if (name.length() > MAX_NAME) throw badRequest("Room name is too long (max " + MAX_NAME + " characters)");
        room.setName(name);

        String description = request.description() == null ? "" : request.description().strip();
        if (description.length() > MAX_DESCRIPTION) {
            throw badRequest("Description is too long (max " + MAX_DESCRIPTION + " characters)");
        }
        room.setDescription(description);

        room.setStartsAt(request.startsAt());

        room.setTracks(checkTracks(request.tracks()));
        room.setHideTracklist(Boolean.TRUE.equals(request.hideTracklist()));

        Integer capacity = request.capacity();
        if (capacity != null && (capacity < 1 || capacity > MAX_CAPACITY)) {
            throw badRequest("Capacity must be between 1 and " + MAX_CAPACITY);
        }
        room.setCapacity(capacity == null ? 0 : capacity);
        room.setChatMode(request.chatMode() == null ? ChatMode.OPEN : request.chatMode());

        String cover = request.coverImage();
        if (cover != null && !cover.isEmpty()) {
            Matcher m = COVER_DATA_URL.matcher(cover);
            if (!m.matches()) throw badRequest("Cover must be a JPEG, PNG, WebP or GIF image");
            byte[] bytes;
            try {
                bytes = Base64.getDecoder().decode(m.group(2));
            } catch (IllegalArgumentException e) {
                throw badRequest("Cover image couldn't be read");
            }
            if (bytes.length > MAX_COVER_BYTES) throw badRequest("Cover image is too big (max 1 MB)");
            room.setCoverImage(bytes);
            room.setCoverImageType(m.group(1));
        }
    }

    private static List<Track> checkTracks(List<Track> tracks) {
        if (tracks == null) return new ArrayList<>();
        if (tracks.size() > MAX_TRACKS) throw badRequest("Too many tracks (max " + MAX_TRACKS + ")");
        for (Track t : tracks) {
            if (t == null || t.uri() == null || !TRACK_URI.matcher(t.uri()).matches()) {
                throw badRequest("Every track needs a Spotify track URI");
            }
        }
        return new ArrayList<>(tracks);
    }

    // The host adds, removes or reorders songs during the party. Listeners pick up the
    // new setlist the next time they refresh the room.
    public Room updateTracks(String roomId, SpotifyUser user, List<Track> tracks) {
        requireHost(roomId, user);
        Room room = findRoomOr404(roomId);
        room.setTracks(checkTracks(tracks));
        return roomRepository.save(room);
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    // The room's cover picture. Anyone with the invite link can see it, since it's on the invite
    // page before you've joined (or logged in). 404 if the host didn't add one.
    public Room getRoomWithCover(String roomId) {
        Room room = findRoomOr404(roomId);
        if (!room.hasCover()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No cover");
        return room;
    }

    // The invite page / recap view of a party. `user` is null when nobody's logged in.
    public RoomPreview getPreview(String roomId, SpotifyUser user) {
        Room room = findRoomOr404(roomId);
        List<Participant> people = participantRepository.findByRoomId(roomId);
        String hostName = people.stream().filter(p -> p.getRole() == Role.HOST)
                .map(Participant::getDisplayName).filter(Objects::nonNull).findFirst().orElse("the host");
        long listeners = people.stream().filter(p -> p.getRole() == Role.LISTENER).count();
        Role yourRole = user == null ? null : people.stream()
                .filter(p -> user.id().equals(p.getSpotifyUserId()))
                .map(Participant::getRole).filter(Objects::nonNull).findFirst().orElse(null);
        List<Track> tracks = room.getTracks() == null ? List.of() : room.getTracks();
        long totalMs = tracks.stream().mapToLong(Track::durationMs).sum();
        boolean hidden = hidesTracksFrom(room, yourRole);
        return new RoomPreview(room.getId(), room.getName(), room.getDescription(), hostName,
                room.getStartsAt(), room.hasCover(), hidden ? List.of() : tracks, room.isHideTracklist(),
                tracks.size(), totalMs, room.getCapacity(), listeners,
                room.getChatMode(), room.getOpenedAt(), room.getFirstPlayedAt(), room.getEndedAt(),
                room.getClosingNote(), yourRole);
    }

    // The host opens the room at (or after) showtime, without starting any music, e.g. to say a few
    // words first. Everyone in the waiting room moves into the party. Opening twice does nothing.
    public void openRoom(String roomId, SpotifyUser user) {
        requireHost(roomId, user);
        Room room = findRoomOr404(roomId);
        if (room.getEndedAt() != null) throw new ResponseStatusException(HttpStatus.GONE, "This party has ended");
        if (room.getOpenedAt() != null) return;
        Instant now = Instant.now();
        if (room.getStartsAt() != null && room.getStartsAt().isAfter(now.plusSeconds(2))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "It isn't showtime yet");
        }
        room.setOpenedAt(now);
        roomRepository.save(room);
    }

    // Saves the host's goodbye note (shown on everyone's recap screen) before the party ends
    public void setClosingNote(String roomId, String note) {
        String trimmed = note == null ? "" : note.strip();
        if (trimmed.isEmpty()) return;
        if (trimmed.length() > MAX_CLOSING_NOTE) {
            throw badRequest("Goodbye note is too long (max " + MAX_CLOSING_NOTE + " characters)");
        }
        Room room = findRoomOr404(roomId);
        room.setClosingNote(trimmed);
        roomRepository.save(room);
    }

    // Safe to call repeatedly (refreshing the page, the host opening their own link):
    // if this Spotify account is already in the room, you get back the existing participant.
    public Participant joinRoom(String roomId, SpotifyUser user) {
        Room room = findRoomOr404(roomId);
        if (room.getEndedAt() != null) {
            throw new ResponseStatusException(HttpStatus.GONE, "This party has ended");
        }

        return participantRepository.findByRoomIdAndSpotifyUserId(roomId, user.id())
                .orElseGet(() -> {
                    // Only new listeners are turned away when it's full; people already in can always come back
                    if (room.getCapacity() > 0
                            && participantRepository.countByRoomIdAndRole(roomId, Role.LISTENER) >= room.getCapacity()) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "This party is full");
                    }
                    Participant listener = new Participant();
                    listener.setRoomId(roomId);
                    listener.setSpotifyUserId(user.id());
                    listener.setDisplayName(user.displayName());
                    listener.setRole(Role.LISTENER);
                    return participantRepository.save(listener);
                });
    }

    // Only people in the room can see who else is in it
    public RoomDetails getRoom(String roomId, SpotifyUser user) {
        Room room = findRoomOr404(roomId);
        Participant viewer = requireParticipant(roomId, user);
        // A hidden tracklist isn't sent to listeners at all (this copy of the room isn't saved)
        if (hidesTracksFrom(room, viewer.getRole())) room.setTracks(List.of());
        return new RoomDetails(room, participantRepository.findByRoomId(roomId));
    }

    // Listeners don't get the songs while the host keeps them hidden; everyone sees them once it's over
    private static boolean hidesTracksFrom(Room room, Role role) {
        return room.isHideTracklist() && role != Role.HOST && room.getEndedAt() == null;
    }

    // The host hides or shows the tracklist to listeners
    public void setTracklistHidden(String roomId, SpotifyUser user, boolean hidden) {
        requireHost(roomId, user);
        Room room = findRoomOr404(roomId);
        room.setHideTracklist(hidden);
        roomRepository.save(room);
    }

    // 403 unless this user has joined the room
    public Participant requireParticipant(String roomId, SpotifyUser user) {
        return participantRepository.findByRoomIdAndSpotifyUserId(roomId, user.id())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "You're not in this room"));
    }

    // 403 unless this user is the room's host
    public Participant requireHost(String roomId, SpotifyUser user) {
        Participant p = requireParticipant(roomId, user);
        if (p.getRole() != Role.HOST) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the host can do that");
        }
        return p;
    }

    // Shared lookup: returns the room, or responds to the client with 404 Not Found.
    private Room findRoomOr404(String roomId) {
        return roomRepository.findById(roomId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Room not found"));
    }
}
