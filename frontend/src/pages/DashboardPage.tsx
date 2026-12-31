import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChatSidebar } from '../components/ChatSidebar';
import { ConversationHeader } from '../components/ConversationHeader';
import { MessageList } from '../components/MessageList';
import { MessageComposer } from '../components/MessageComposer';
import { ConnectionStatus } from '../components/ConnectionStatus';
import { ProfileMenu } from '../components/ProfileMenu';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ForwardMessageModal } from '../components/ForwardMessageModal';
import { ContactInfoPanel, type InfoTab } from '../components/ContactInfoPanel';
import { ThemeSelectorModal } from '../components/ThemeSelectorModal';
import { ChatLockModal } from '../components/ChatLockModal';
import { getChatLockConfig, isConvLocked } from '../utils/chatLock';
import { useWebSocket } from '../hooks/useWebSocket';
import { useConversations } from '../hooks/useConversations';
import { useAuthStore } from '../store/authStore';
import { useConversationStore } from '../store/conversationStore';
import api, { conversationsApi, devicesApi, attachmentsApi } from '../services/api';
import { wsService } from '../services/websocket';
import { encryptionService } from '../services/encryption';
import type { Message } from '../types';
import { v4 as uuidv4 } from 'uuid';
import clsx from 'clsx';
import { ShieldCheck, MessageSquarePlus } from 'lucide-react';
import toast from 'react-hot-toast';

export function DashboardPage() {
  const navigate = useNavigate();
  const { user, isAuthenticated, deviceId } = useAuthStore();
  const { status: wsStatus } = useWebSocket();
  const { conversations, loading: loadingConvs, refresh: refreshConvs } = useConversations();
  const { activeConversationId, messages, setActiveConversation, setMessages, addMessage } = useConversationStore();

  const [loadingMessages, setLoadingMessages] = useState(false);
  const [mobileView, setMobileView] = useState<'list' | 'conversation'>('list');
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const [typingByConv, setTypingByConv] = useState<Record<string, boolean>>({});
  const [uploadingFile, setUploadingFile] = useState(false);
  const [forwardingMessage, setForwardingMessage] = useState<Message | null>(null);
  const [forwarding, setForwarding] = useState(false);
  const [showContactInfo, setShowContactInfo] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [unlockedConvs, setUnlockedConvs] = useState<Set<string>>(new Set());
  const [lockTick, setLockTick] = useState(0);
  const [infoTab, setInfoTab] = useState<InfoTab>('overview');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [mutedConvs, setMutedConvs] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('chat_muted_convs') || '{}');
    } catch {
      return {};
    }
  });
  const [translateByConv, setTranslateByConv] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('chat_translate_by_conv') || '{}');
    } catch {
      return {};
    }
  });
  const [themeByConv, setThemeByConv] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem('chat_themes_by_conv') || '{}');
    } catch {
      return {};
    }
  });
  const [wallpaperByConv, setWallpaperByConv] = useState<Record<string, string | null>>(() => {
    try {
      return JSON.parse(localStorage.getItem('chat_wallpapers_by_conv') || '{}');
    } catch {
      return {};
    }
  });
  const defaultWallpaper = (() => {
    try {
      return localStorage.getItem('chat_default_wallpaper') || null;
    } catch {
      return null;
    }
  })();

  const currentUserId = user?.id;

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    // Keep this user's local P-256 key synced with the server key bundle
    if (currentUserId) {
      (async () => {
        try {
          const identity = await encryptionService.getOrCreateIdentity(currentUserId);
          if (!identity || !encryptionService.isValidP256PublicKeyHex(identity.publicKeyHex)) return;
          let serverPub: string | null = null;
          try {
            const bundleRes = await devicesApi.getKeyBundle(currentUserId);
            serverPub = bundleRes.data?.identity_public_key || null;
          } catch {
            serverPub = null;
          }
          if (!serverPub || serverPub.toLowerCase() !== identity.publicKeyHex.toLowerCase()) {
            const { signedPrekey, signature } = await encryptionService.generateSignedPrekey();
            await devicesApi.register({
              identity_public_key: identity.publicKeyHex,
              signed_prekey: signedPrekey,
              signed_prekey_signature: signature,
            });
          }
        } catch (err) {
          console.warn('Device key sync warning:', err);
        }
      })();
    }
  }, [isAuthenticated, currentUserId, navigate]);

  // Presence updates handler
  useEffect(() => {
    const unsub = wsService.on('presence.update', (payload) => {
      const { user_id, online } = payload as { user_id: string; online: boolean };
      setOnlineUsers((prev) => {
        const next = new Set(prev);
        if (online) {
          next.add(user_id);
        } else {
          next.delete(user_id);
        }
        return next;
      });
    });
    return () => {
      unsub();
    };
  }, []);

  // Typing indicator updates handler
  useEffect(() => {
    const unsubStart = wsService.on('typing.start', (payload) => {
      const { conversation_id, user_id } = payload as { conversation_id: string; user_id: string };
      if (user_id !== currentUserId) {
        setTypingByConv((prev) => ({ ...prev, [conversation_id]: true }));
      }
    });
    const unsubStop = wsService.on('typing.stop', (payload) => {
      const { conversation_id, user_id } = payload as { conversation_id: string; user_id: string };
      if (user_id !== currentUserId) {
        setTypingByConv((prev) => ({ ...prev, [conversation_id]: false }));
      }
    });
    return () => {
      unsubStart();
      unsubStop();
    };
  }, [currentUserId]);

  // Shared chat theme updates from the opposite user
  useEffect(() => {
    const unsubTheme = wsService.on('theme.update', (payload) => {
      const { conversation_id, color, wallpaper } = payload as {
        conversation_id: string;
        color?: string;
        wallpaper?: string | null;
      };
      if (!conversation_id) return;
      if (color) {
        setThemeByConv((prev) => {
          const next = { ...prev, [conversation_id]: color };
          try {
            localStorage.setItem('chat_themes_by_conv', JSON.stringify(next));
          } catch {}
          return next;
        });
      }
      setWallpaperByConv((prev) => {
        const next = { ...prev, [conversation_id]: wallpaper ?? null };
        try {
          localStorage.setItem('chat_wallpapers_by_conv', JSON.stringify(next));
        } catch {}
        return next;
      });
      toast.success('Chat theme updated by your contact');
    });
    return () => {
      unsubTheme();
    };
  }, []);

  const loadMessages = useCallback(async (convId: string) => {
    setLoadingMessages(true);
    try {
      const res = await conversationsApi.getMessages(convId);
      const raw = res.data as Message[];

      const decrypted: Message[] = await Promise.all(
        raw.map(async (m) => {
          const payloadEnc = m.encrypted_payload || m.encryptedPayload || '';
          let plain = '';
          try {
            plain = await encryptionService.decrypt(payloadEnc, currentUserId);
          } catch {
            plain = '🔒 [Encrypted message]';
          }
          return {
            ...m,
            client_message_id: m.client_message_id || m.clientMessageId || m.id,
            conversation_id: convId,
            decryptedContent: plain,
            status: 'delivered' as const,
          };
        })
      );
      setMessages(convId, decrypted);
    } catch (e) {
      console.error('Failed to load messages', e);
    } finally {
      setLoadingMessages(false);
    }
  }, [setMessages, currentUserId]);

  const handleSelectConversation = (id: string) => {
    setActiveConversation(id);
    setMobileView('conversation');
    setSearchOpen(false);
    setSearchQuery('');
    setShowContactInfo(false);
    loadMessages(id);
    wsService.send({ type: 'message.read', payload: { conversation_id: id } });
  };

  const toggleMute = (convId: string) => {
    setMutedConvs((prev) => {
      const next = { ...prev, [convId]: !prev[convId] };
      try {
        localStorage.setItem('chat_muted_convs', JSON.stringify(next));
      } catch {}
      toast.success(next[convId] ? 'Notifications muted' : 'Notifications unmuted');
      return next;
    });
  };

  const applySharedChatTheme = (convId: string, color: string, wallpaperUrl: string | null) => {
    setThemeByConv((prev) => {
      const next = { ...prev, [convId]: color };
      try {
        localStorage.setItem('chat_themes_by_conv', JSON.stringify(next));
      } catch {}
      return next;
    });
    setWallpaperByConv((prev) => {
      const next = { ...prev, [convId]: wallpaperUrl };
      try {
        localStorage.setItem('chat_wallpapers_by_conv', JSON.stringify(next));
      } catch {}
      return next;
    });
    // Sync to the opposite user in real time over WebSocket
    wsService.send({
      type: 'theme.update',
      payload: {
        conversation_id: convId,
        color,
        wallpaper: wallpaperUrl,
      },
    });
    setShowThemeModal(false);
    toast.success('Chat theme applied for both users!');
  };

  const handleSendMessage = async (text: string) => {
    if (!activeConversationId || !user) return;

    const conv = conversations.find((c) => c.id === activeConversationId);
    const recipient = conv?.members.find((m) => m.user_id !== currentUserId);
    if (!recipient) return;

    const clientMessageId = uuidv4();
    const nowIso = new Date().toISOString();

    // 1. Optimistic UI update
    const optimistic: Message = {
      id: clientMessageId,
      client_message_id: clientMessageId,
      conversation_id: activeConversationId,
      sender_device_id: deviceId || 'device_primary',
      sender_id: user.id,
      sender_login_id: user.login_id || user.loginId || '',
      encrypted_payload: '',
      protocol_version: 1,
      server_sequence: Date.now(),
      created_at: nowIso,
      decryptedContent: text,
      status: 'sending',
    };
    addMessage(activeConversationId, optimistic);

    try {
      // 2. Client-side ECDH P-256 + HKDF-SHA256 + AES-GCM 256 encryption before sending
      const bundleRes = await devicesApi.getKeyBundle(recipient.user_id);
      const recipientKeyHex: string | null = bundleRes.data?.identity_public_key || null;

      const { ciphertext, protocolVersion } = await encryptionService.encrypt(
        recipientKeyHex,
        text,
        currentUserId
      );

      // 3. Send over WebSocket
      wsService.send({
        type: 'message.send',
        payload: {
          client_message_id: clientMessageId,
          conversation_id: activeConversationId,
          encrypted_payload: ciphertext,
          protocol_version: protocolVersion,
        },
      });
    } catch (e: any) {
      console.error('Failed to send encrypted message', e);
      const msg = e?.message || 'Could not encrypt message (recipient key missing).';
      toast.error(msg);
      useConversationStore.getState().updateMessageStatus(activeConversationId, clientMessageId, 'failed');
    }
  };

  const handleSendFile = async (file: File) => {
    if (!activeConversationId || !user) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error('File exceeds maximum allowed size (10 MB).');
      return;
    }
    setUploadingFile(true);
    try {
      const { data } = await attachmentsApi.upload(activeConversationId, file);
      const marker = `__ATTACHMENT__:${JSON.stringify({
        id: data.id,
        filename: data.filename,
        content_type: data.content_type,
        size_bytes: data.size_bytes,
      })}`;
      await handleSendMessage(marker);
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || 'Failed to upload attachment.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleForwardToConversation = async (targetConvId: string) => {
    if (!forwardingMessage || !user) return;
    const conv = conversations.find((c) => c.id === targetConvId);
    const recipient = conv?.members.find((m) => m.user_id !== currentUserId);
    if (!recipient) return;

    setForwarding(true);
    try {
      let forwardText = forwardingMessage.decryptedContent || '';

      // Re-upload attachments into target conversation so membership auth stays strict
      if (forwardText.startsWith('__ATTACHMENT__:')) {
        const meta = JSON.parse(forwardText.slice('__ATTACHMENT__:'.length));
        const blobRes = await api.get(`/attachments/${meta.id}`, { responseType: 'blob' });
        const file = new File([blobRes.data], meta.filename, { type: meta.content_type });
        const upRes = await attachmentsApi.upload(targetConvId, file);
        forwardText = `__ATTACHMENT__:${JSON.stringify({
          id: upRes.data.id,
          filename: upRes.data.filename,
          content_type: upRes.data.content_type,
          size_bytes: upRes.data.size_bytes,
        })}`;
      }

      const bundleRes = await devicesApi.getKeyBundle(recipient.user_id);
      const recipientKeyHex: string | null = bundleRes.data?.identity_public_key || null;
      const { ciphertext, protocolVersion } = await encryptionService.encrypt(
        recipientKeyHex,
        forwardText,
        currentUserId
      );

      const clientMessageId = uuidv4();
      addMessage(targetConvId, {
        id: clientMessageId,
        client_message_id: clientMessageId,
        conversation_id: targetConvId,
        sender_device_id: deviceId || 'device_primary',
        sender_id: user.id,
        sender_login_id: user.login_id || user.loginId || '',
        encrypted_payload: ciphertext,
        protocol_version: protocolVersion,
        server_sequence: Date.now(),
        created_at: new Date().toISOString(),
        decryptedContent: forwardText,
        status: 'sending',
      });

      wsService.send({
        type: 'message.send',
        payload: {
          client_message_id: clientMessageId,
          conversation_id: targetConvId,
          encrypted_payload: ciphertext,
          protocol_version: protocolVersion,
        },
      });

      toast.success(`Forwarded to ${recipient.login_id}`);
      setForwardingMessage(null);
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || e?.message || 'Failed to forward message.');
    } finally {
      setForwarding(false);
    }
  };

  const activeConv = conversations.find((c) => c.id === activeConversationId);
  const otherMember = activeConv?.members.find((m) => m.user_id !== currentUserId);
  const isRecipientOnline = otherMember ? onlineUsers.has(otherMember.user_id) : false;
  const activeMuted = activeConversationId ? Boolean(mutedConvs[activeConversationId]) : false;
  const activeTranslate = activeConversationId ? Boolean(translateByConv[activeConversationId]) : false;
  const activeTheme = (activeConversationId && themeByConv[activeConversationId]) || '#1579e6';
  const activeLockConfig = getChatLockConfig(currentUserId);
  const activeConvNeedsUnlock = Boolean(
    lockTick >= 0 &&
      activeConversationId &&
      activeLockConfig &&
      isConvLocked(currentUserId, activeConversationId) &&
      !unlockedConvs.has(activeConversationId)
  );
  const activeWallpaper = activeConversationId
    ? activeConversationId in wallpaperByConv
      ? wallpaperByConv[activeConversationId]
      : defaultWallpaper
    : null;
  const rawConvMessages = activeConversationId ? (messages[activeConversationId] ?? []) : [];
  const displayedMessages = searchQuery.trim()
    ? rawConvMessages.filter((m) =>
        (m.decryptedContent || '').toLowerCase().includes(searchQuery.trim().toLowerCase())
      )
    : rawConvMessages;

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-[var(--color-bg-primary)] overflow-hidden select-none">
      <ConnectionStatus status={wsStatus} />

      {/* Top Application Header:
          Shown on desktop always; on mobile, ONLY shown when in conversation list view.
          When a conversation is open on mobile, ConversationHeader takes over full top bar!
      */}
      <header
        className={clsx(
          'items-center justify-between px-4 h-14 border-b border-[var(--color-border)] bg-[var(--color-bg-card)] flex-shrink-0 z-10 safe-top',
          mobileView === 'conversation' ? 'hidden md:flex' : 'flex'
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[var(--color-accent)]/15 text-[var(--color-accent)] flex items-center justify-center font-bold text-sm">
            🔒
          </div>
          <span className="font-bold text-sm tracking-tight text-[var(--color-text-primary)]">
            Private <span className="text-[var(--color-accent)]">Chat</span>
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 ml-2">
            <ShieldCheck size={12} />
            <span>Encrypted Tunnel</span>
          </span>
        </div>

        <ProfileMenu />
      </header>

      {/* Main Body */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Left Sidebar (Conversation List) */}
        <div
          className={clsx(
            'w-full md:w-80 lg:w-96 flex-shrink-0 flex flex-col border-r border-[var(--color-border)] bg-[var(--color-bg-primary)]',
            mobileView === 'list' ? 'flex' : 'hidden md:flex'
          )}
        >
          {loadingConvs ? (
            <div className="flex-1 flex items-center justify-center">
              <LoadingSpinner />
            </div>
          ) : (
            <ChatSidebar
              conversations={conversations}
              activeId={activeConversationId}
              onSelect={handleSelectConversation}
            />
          )}
        </div>

        {/* Right Panel (Active Conversation) */}
        <div
          style={
            activeConversationId && themeByConv[activeConversationId]
              ? ({ '--color-bubble-sent': activeTheme, '--color-accent': activeTheme } as React.CSSProperties)
              : undefined
          }
          className={clsx(
            'flex-1 flex flex-col overflow-hidden bg-[var(--color-bg-secondary)]/30 relative',
            mobileView === 'conversation' ? 'flex' : 'hidden md:flex'
          )}
        >
          {activeConversationId && otherMember ? (
            <>
              <ConversationHeader
                loginId={otherMember.login_id}
                isOnline={isRecipientOnline}
                isTyping={Boolean(typingByConv[activeConversationId])}
                encryptionReady={encryptionService.isReady}
                muted={activeMuted}
                chatTheme={activeTheme}
                searchOpen={searchOpen}
                searchQuery={searchQuery}
                onSearchOpenChange={setSearchOpen}
                onSearchQueryChange={setSearchQuery}
                onToggleMute={() => toggleMute(activeConversationId)}
                onOpenThemeSelector={() => setShowThemeModal(true)}
                onOpenInfo={(tab = 'overview') => {
                  setInfoTab(tab);
                  setShowContactInfo(true);
                }}
                onBack={() => {
                  setMobileView('list');
                  setActiveConversation(null);
                  setShowContactInfo(false);
                  refreshConvs();
                }}
              />

              <div
                className="flex-1 flex flex-col overflow-hidden relative"
                style={
                  activeWallpaper
                    ? {
                        backgroundImage: `linear-gradient(rgba(6, 16, 33, 0.42), rgba(6, 16, 33, 0.42)), url(${activeWallpaper})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }
                    : undefined
                }
              >
                {activeConvNeedsUnlock ? (
                  <div className="flex-1 flex items-center justify-center text-xs text-white/80">
                    🔒 This chat is locked. Enter your {activeLockConfig?.type === 'pin' ? 'PIN' : 'pattern'} to view.
                  </div>
                ) : loadingMessages ? (
                  <div className="flex-1 flex items-center justify-center">
                    <LoadingSpinner />
                  </div>
                ) : (
                  <MessageList
                    messages={displayedMessages}
                    currentUserId={currentUserId ?? ''}
                    translateToTamil={activeTranslate}
                    onForward={(msg) => setForwardingMessage(msg)}
                  />
                )}

                <MessageComposer
                  onSend={handleSendMessage}
                  onSendFile={handleSendFile}
                  disabled={wsStatus !== 'connected'}
                  uploading={uploadingFile}
                  hasWallpaper={Boolean(activeWallpaper)}
                  onTypingChange={(typing) => {
                    wsService.send({
                      type: typing ? 'typing.start' : 'typing.stop',
                      payload: { conversation_id: activeConversationId },
                    });
                  }}
                />
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[var(--color-text-secondary)]">
              <div className="w-16 h-16 rounded-3xl bg-[var(--color-bg-card)] border border-[var(--color-border)] shadow-xs flex items-center justify-center text-3xl mb-4">
                💬
              </div>
              <h3 className="font-bold text-base text-[var(--color-text-primary)] mb-1">
                Your Private Workspace
              </h3>
              <p className="text-xs max-w-sm leading-relaxed mb-6">
                Select a conversation from the sidebar or search for a contact's unique Login ID to initiate an end-to-end encrypted chat.
              </p>
              <button
                onClick={() => navigate('/contacts/search')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--color-accent)] text-white text-xs font-semibold hover:bg-[var(--color-accent-hover)] active:scale-95 transition-all shadow-sm cursor-pointer"
              >
                <MessageSquarePlus size={15} />
                <span>Search User by Login ID</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {showThemeModal && activeConversationId && otherMember && (
        <ThemeSelectorModal
          peerLoginId={otherMember.login_id}
          initialColor={activeTheme}
          initialWallpaper={activeWallpaper}
          onClose={() => setShowThemeModal(false)}
          onApply={(color, wp) => applySharedChatTheme(activeConversationId, color, wp)}
        />
      )}

      {showContactInfo && activeConversationId && otherMember && (
        <ContactInfoPanel
          conversationId={activeConversationId}
          currentUserId={currentUserId ?? ''}
          loginId={otherMember.login_id}
          isOnline={isRecipientOnline}
          messages={rawConvMessages}
          initialTab={infoTab}
          muted={activeMuted}
          translateEnabled={activeTranslate}
          onToggleMute={() => toggleMute(activeConversationId)}
          onTranslateChange={(enabled) => {
            setTranslateByConv((prev) => {
              const next = { ...prev, [activeConversationId]: enabled };
              try {
                localStorage.setItem('chat_translate_by_conv', JSON.stringify(next));
              } catch {}
              return next;
            });
          }}
          onLockChange={(isLocked) => {
            setLockTick((t) => t + 1);
            if (isLocked) {
              setUnlockedConvs((prev) => {
                const next = new Set(prev);
                next.delete(activeConversationId);
                return next;
              });
            } else {
              setUnlockedConvs((prev) => new Set(prev).add(activeConversationId));
            }
          }}
          onClose={() => setShowContactInfo(false)}
        />
      )}

      {activeConvNeedsUnlock && activeConversationId && otherMember && currentUserId && activeLockConfig && (
        <ChatLockModal
          mode="unlock"
          userId={currentUserId}
          lockType={activeLockConfig.type}
          peerLoginId={otherMember.login_id}
          onClose={() => {
            setActiveConversation(null);
            setMobileView('list');
          }}
          onUnlocked={() => {
            setUnlockedConvs((prev) => new Set(prev).add(activeConversationId));
          }}
        />
      )}

      {forwardingMessage && (
        <ForwardMessageModal
          message={forwardingMessage}
          conversations={conversations}
          currentUserId={currentUserId ?? ''}
          sending={forwarding}
          onClose={() => setForwardingMessage(null)}
          onConfirm={handleForwardToConversation}
        />
      )}
    </div>
  );
}
