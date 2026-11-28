package com.anikamalhotra.listening_party.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.chat.ChatMessage.Kind;
import com.anikamalhotra.listening_party.room.ChatMode;
import com.anikamalhotra.listening_party.room.Participant;
import com.anikamalhotra.listening_party.room.Role;
import com.anikamalhotra.listening_party.room.Room;
import com.anikamalhotra.listening_party.room.RoomRepository;
import com.anikamalhotra.listening_party.room.RoomService;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;

// Each chat mode lets listeners do only what the host chose
class ChatServiceTest {
    static final String ROOM = "room1";
    static final SpotifyUser HOST = new SpotifyUser("host-id", "Host");
    static final SpotifyUser LISTENER = new SpotifyUser("listener-id", "Listener");
    static final SpotifyUser OTHER = new SpotifyUser("other-id", "Other");

    ChatMessageRepository chats = mock(ChatMessageRepository.class);
    RoomRepository rooms = mock(RoomRepository.class);
    RoomService roomService = mock(RoomService.class);
    SimpMessagingTemplate broker = mock(SimpMessagingTemplate.class);
    ChatService service = new ChatService(chats, rooms, roomService, broker);
    Room room = new Room();

    @BeforeEach
    void setUp() {
        room.setId(ROOM);
        when(rooms.findById(ROOM)).thenReturn(Optional.of(room));
        when(roomService.requireParticipant(ROOM, HOST)).thenReturn(participant(Role.HOST));
        when(roomService.requireParticipant(ROOM, LISTENER)).thenReturn(participant(Role.LISTENER));
        when(roomService.requireParticipant(ROOM, OTHER)).thenReturn(participant(Role.LISTENER));
        when(chats.save(any(ChatMessage.class))).thenAnswer(inv -> {
            ChatMessage m = inv.getArgument(0);
            if (m.getId() == null) m.setId("msg-" + m.getText().hashCode());
            return m;
        });
    }

    static Participant participant(Role role) {
        Participant p = new Participant();
        p.setRole(role);
        return p;
    }

    ChatMessage send(SpotifyUser who, String text) {
        return service.send(ROOM, who, new SendChatRequest(text, null));
    }

    @Test
    void openChatGoesToEveryone() {
        room.setChatMode(ChatMode.OPEN);
        ChatMessage m = send(LISTENER, "hi");
        assertThat(m.getKind()).isEqualTo(Kind.MESSAGE);
        verify(broker).convertAndSend(ChatService.chatTopic(ROOM), m);
    }

    @Test
    void offMeansNobodyCanChat() {
        room.setChatMode(ChatMode.OFF);
        assertThatThrownBy(() -> send(LISTENER, "hi")).hasMessageContaining("off");
        assertThatThrownBy(() -> send(HOST, "hi")).hasMessageContaining("off");
        verify(chats, never()).save(any());
    }

    @Test
    void reactionsOnlyAllowsTheEmojiButtons() {
        room.setChatMode(ChatMode.REACTIONS);
        assertThat(send(LISTENER, "🔥").getKind()).isEqualTo(Kind.REACTION);
        assertThatThrownBy(() -> send(LISTENER, "hello")).hasMessageContaining("reactions");
    }

    @Test
    void reactionButtonsWorkInEveryModeButOff() {
        for (ChatMode mode : new ChatMode[] {ChatMode.OPEN, ChatMode.REACTIONS, ChatMode.QA}) {
            room.setChatMode(mode);
            assertThat(send(LISTENER, "❤️").getKind()).isEqualTo(Kind.REACTION);
        }
        room.setChatMode(ChatMode.OFF);
        assertThatThrownBy(() -> send(LISTENER, "❤️")).hasMessageContaining("off");
    }

    @Test
    void theHostCanAlwaysTypeUnlessChatIsOff() {
        room.setChatMode(ChatMode.REACTIONS);
        assertThat(send(HOST, "welcome!").getKind()).isEqualTo(Kind.MESSAGE);
        room.setChatMode(ChatMode.QA);
        assertThat(send(HOST, "next song is a banger").getKind()).isEqualTo(Kind.MESSAGE);
    }

    @Test
    void questionsOnlyGoToTheHost() {
        room.setChatMode(ChatMode.QA);
        ChatMessage q = send(LISTENER, "what's this song?");
        assertThat(q.getKind()).isEqualTo(Kind.QUESTION);
        verify(broker).convertAndSend(ChatService.questionsTopic(ROOM), q);
        verify(broker, never()).convertAndSend(eq(ChatService.chatTopic(ROOM)), any(Object.class));
    }

    @Test
    void answeringShowsTheQuestionAndAnswerToEveryone() {
        room.setChatMode(ChatMode.QA);
        ChatMessage q = send(LISTENER, "what's this song?");
        when(chats.findById(q.getId())).thenReturn(Optional.of(q));

        ChatMessage a = service.send(ROOM, HOST, new SendChatRequest("track 3!", q.getId()));

        assertThat(q.isAnswered()).isTrue();
        assertThat(a.getKind()).isEqualTo(Kind.ANSWER);
        assertThat(a.getReplyToText()).isEqualTo("what's this song?");
        assertThat(a.getReplyToName()).isEqualTo("Listener");
        verify(broker).convertAndSend(ChatService.chatTopic(ROOM), a);
    }

    @Test
    void listenersCantAnswerQuestions() {
        room.setChatMode(ChatMode.QA);
        assertThatThrownBy(() -> service.send(ROOM, LISTENER, new SendChatRequest("me!", "some-question")))
                .hasMessageContaining("Only the host");
    }

    @Test
    void listenersOnlySeeTheirOwnUnansweredQuestions() {
        ChatMessage mine = question("mine", LISTENER, false);
        ChatMessage theirs = question("theirs", OTHER, false);
        ChatMessage answered = question("answered", LISTENER, true);
        ChatMessage chat = new ChatMessage();
        chat.setText("hi");
        when(chats.findTop100ByRoomIdOrderBySentAtMsDesc(ROOM))
                .thenReturn(new ArrayList<>(List.of(chat, answered, theirs, mine)));

        assertThat(service.history(ROOM, LISTENER)).containsExactly(mine, chat);
        assertThat(service.history(ROOM, HOST)).containsExactly(mine, theirs, answered, chat);
    }

    static ChatMessage question(String text, SpotifyUser from, boolean answered) {
        ChatMessage q = new ChatMessage();
        q.setText(text);
        q.setKind(Kind.QUESTION);
        q.setSpotifyUserId(from.id());
        q.setAnswered(answered);
        return q;
    }
}
