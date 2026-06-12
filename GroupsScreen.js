import { useState, useEffect } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ScrollView, Modal, TextInput, Switch, ActivityIndicator } from 'react-native';
import { collection, addDoc, query, where, getDocs, onSnapshot, updateDoc, doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebaseConfig';
import { signOut } from 'firebase/auth';
import Toast from 'react-native-toast-message';

export default function GroupsScreen({ onSelectGroup, onShowProfile, onShowRequests }) {
  const [groups, setGroups] = useState([]);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showJoinGroup, setShowJoinGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [totalPendingRequests, setTotalPendingRequests] = useState(0);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [joiningGroup, setJoiningGroup] = useState(false);
  const [userName, setUserName] = useState('');

  useEffect(() => {
    const userId = auth.currentUser.uid;
    const groupsRef = collection(db, 'groups');
    const q = query(groupsRef, where('members', 'array-contains', userId));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const groupsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setGroups(groupsData);

      // Count total pending requests for groups where user is admin
      let totalPending = 0;
      groupsData.forEach(group => {
        if (group.createdBy === userId && group.pendingRequests && group.pendingRequests.length > 0) {
          totalPending += group.pendingRequests.length;
        }
      });
      setTotalPendingRequests(totalPending);
    });

    return () => unsubscribe();
  }, []);

  // Fetch user name
  useEffect(() => {
    const fetchUserName = async () => {
      try {
        const userId = auth.currentUser.uid;
        const userDoc = await getDoc(doc(db, 'users', userId));
        if (userDoc.exists()) {
          setUserName(userDoc.data().name || auth.currentUser.email.split('@')[0]);
        } else {
          setUserName(auth.currentUser.email.split('@')[0]);
        }
      } catch (error) {
        setUserName(auth.currentUser.email.split('@')[0]);
      }
    };
    fetchUserName();
  }, []);

  const createGroup = async () => {
    if (!groupName.trim()) {
      Toast.show({
        type: 'error',
        text1: 'Group name required',
        text2: 'Please enter a group name',
        position: 'bottom',
      });
      return;
    }

    setCreatingGroup(true);

    Toast.show({
      type: 'info',
      text1: 'Creating group...',
      position: 'bottom',
      visibilityTime: 2000,
    });

    try {
      const userId = auth.currentUser.uid;
      const userEmail = auth.currentUser.email;
      const code = Math.random().toString(36).substring(2, 8).toUpperCase();

      await addDoc(collection(db, 'groups'), {
        name: groupName.trim(),
        code: code,
        createdBy: userId,
        members: [userId],
        memberEmails: [userEmail],
        isPrivate: isPrivate,
        pendingRequests: [],
        createdAt: new Date().toISOString()
      });

      Toast.show({
        type: 'success',
        text1: 'Group Created! 🎉',
        text2: `Share code: ${code}`,
        position: 'bottom',
        visibilityTime: 4000,
      });

      setGroupName('');
      setIsPrivate(false);
      setShowCreateGroup(false);
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Failed to create group',
        position: 'bottom',
      });
    } finally {
      setCreatingGroup(false);
    }
  };

  const joinGroup = async () => {
    if (!groupCode.trim()) {
      Toast.show({
        type: 'error',
        text1: 'Group code required',
        text2: 'Please enter a group code',
        position: 'bottom',
      });
      return;
    }

    setJoiningGroup(true);

    Toast.show({
      type: 'info',
      text1: 'Finding group...',
      position: 'bottom',
      visibilityTime: 2000,
    });

    try {
      const userId = auth.currentUser.uid;
      const userEmail = auth.currentUser.email;

      const groupsRef = collection(db, 'groups');
      const q = query(groupsRef, where('code', '==', groupCode.toUpperCase()));
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        Toast.show({
          type: 'error',
          text1: 'Invalid group code',
          position: 'bottom',
        });
        return;
      }

      const groupDoc = snapshot.docs[0];
      const groupData = groupDoc.data();

      if (groupData.members.includes(userId)) {
        Toast.show({
          type: 'info',
          text1: 'Already a member',
          text2: 'You are already in this group',
          position: 'bottom',
        });
        setGroupCode('');
        setShowJoinGroup(false);
        return;
      }

      // Check if group is private
      if (groupData.isPrivate) {
        const pendingRequests = groupData.pendingRequests || [];

        // Check if there's already a pending or recent request
        const existingRequestQuery = query(
          collection(db, 'groupRequests'),
          where('groupId', '==', groupDoc.id),
          where('userId', '==', userId)
        );
        const existingRequestSnapshot = await getDocs(existingRequestQuery);

        if (!existingRequestSnapshot.empty) {
          const latestRequest = existingRequestSnapshot.docs[0].data();
          if (latestRequest.status === 'pending') {
            Toast.show({
              type: 'info',
              text1: 'Request Already Sent',
              text2: 'Your join request is awaiting approval',
              position: 'bottom',
            });
            setGroupCode('');
            setShowJoinGroup(false);
            return;
          }
        }

        // Add to pending requests in group
        await updateDoc(doc(db, 'groups', groupDoc.id), {
          pendingRequests: [...pendingRequests, userId]
        });

        // Create request record
        await addDoc(collection(db, 'groupRequests'), {
          groupId: groupDoc.id,
          groupName: groupData.name,
          groupAdminId: groupData.createdBy,
          userId: userId,
          userEmail: userEmail,
          status: 'pending',
          type: 'join_request',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });

        Toast.show({
          type: 'success',
          text1: 'Request Sent! ⏳',
          text2: 'Waiting for admin approval',
          position: 'bottom',
        });
        setGroupCode('');
        setShowJoinGroup(false);
        return;
      }

      // Public group - join directly
      const updatedMembers = [...groupData.members, userId];
      const updatedMemberEmails = [...groupData.memberEmails, userEmail];

      await updateDoc(doc(db, 'groups', groupDoc.id), {
        members: updatedMembers,
        memberEmails: updatedMemberEmails
      });

      // Create notification for joining public group
      await addDoc(collection(db, 'groupRequests'), {
        groupId: groupDoc.id,
        groupName: groupData.name,
        userId: userId,
        userEmail: userEmail,
        status: 'approved',
        type: 'public_join',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      Toast.show({
        type: 'success',
        text1: 'Joined Group! 🎉',
        text2: groupData.name,
        position: 'bottom',
      });
      setGroupCode('');
      setShowJoinGroup(false);
    } catch (error) {
      console.error('Error joining group:', error);
      Toast.show({
        type: 'error',
        text1: 'Failed to join group',
        text2: error.message,
        position: 'bottom',
      });
    } finally {
      setJoiningGroup(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      Alert.alert('Error', 'Failed to logout');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <TouchableOpacity style={styles.userInfo} onPress={onShowProfile}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {userName ? userName.charAt(0).toUpperCase() : auth.currentUser?.email?.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View>
              <Text style={styles.greeting}>Welcome back!</Text>
              <Text style={styles.userEmail}>{userName || auth.currentUser?.email}</Text>
            </View>
          </TouchableOpacity>
          <View style={styles.headerButtons}>
            <TouchableOpacity style={styles.requestsIconButton} onPress={onShowRequests}>
              <Text style={styles.requestsIconText}>📬</Text>
              {totalPendingRequests > 0 && (
                <View style={styles.requestsBadge}>
                  <Text style={styles.requestsBadgeText}>{totalPendingRequests}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
              <Text style={styles.logoutText}>Logout</Text>
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.title}>Your Groups</Text>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {groups.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>🏖️</Text>
            <Text style={styles.emptyTitle}>No groups yet</Text>
            <Text style={styles.emptyText}>Create a group or join one with a code to start splitting expenses</Text>
          </View>
        ) : (
          <View style={styles.section}>
            {groups.map(group => (
              <TouchableOpacity
                key={group.id}
                style={styles.groupCard}
                onPress={() => onSelectGroup(group)}
              >
                <View style={styles.groupIcon}>
                  <Text style={styles.groupIconText}>👥</Text>
                </View>
                <View style={styles.groupInfo}>
                  <Text style={styles.groupName}>{group.name}</Text>
                  <Text style={styles.groupDetail}>
                    {group.memberEmails.length} member{group.memberEmails.length !== 1 ? 's' : ''}
                  </Text>
                  <View style={styles.codeTag}>
                    <Text style={styles.groupCode}>{group.code}</Text>
                  </View>
                </View>
                <Text style={styles.arrow}>›</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <View style={styles.actionButtons}>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => setShowCreateGroup(true)}
          >
            <Text style={styles.actionButtonIcon}>+</Text>
            <Text style={styles.actionButtonText}>Create New Group</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, styles.joinButton]}
            onPress={() => setShowJoinGroup(true)}
          >
            <Text style={styles.actionButtonIcon}>🔗</Text>
            <Text style={styles.actionButtonText}>Join with Code</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Create Group Modal */}
      <Modal visible={showCreateGroup} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Create Group</Text>
            <TextInput
              style={styles.input}
              placeholder="Group name (e.g., Trip to Goa)"
              value={groupName}
              onChangeText={setGroupName}
              autoFocus
            />

            <View style={styles.switchContainer}>
              <View style={styles.switchInfo}>
                <Text style={styles.switchLabel}>🔒 Private Group</Text>
                <Text style={styles.switchDescription}>
                  Require approval for new members
                </Text>
              </View>
              <Switch
                value={isPrivate}
                onValueChange={setIsPrivate}
                trackColor={{ false: '#E2E8F0', true: '#8B5CF6' }}
                thumbColor={isPrivate ? '#fff' : '#f4f4f4'}
              />
            </View>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => {
                  setShowCreateGroup(false);
                  setGroupName('');
                  setIsPrivate(false);
                }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveButton, creatingGroup && styles.saveButtonDisabled]}
                onPress={createGroup}
                disabled={creatingGroup}
              >
                {creatingGroup ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={styles.saveButtonText}>Create</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Join Group Modal */}
      <Modal visible={showJoinGroup} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Join Group</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter group code"
              value={groupCode}
              onChangeText={setGroupCode}
              autoCapitalize="characters"
              autoFocus
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => {
                  setShowJoinGroup(false);
                  setGroupCode('');
                }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveButton, joiningGroup && styles.saveButtonDisabled]}
                onPress={joinGroup}
                disabled={joiningGroup}
              >
                {joiningGroup ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={styles.saveButtonText}>Join</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  header: {
    backgroundColor: '#8B5CF6',
    paddingTop: 50,
    paddingBottom: 24,
    paddingHorizontal: 20,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  avatarText: {
    color: 'white',
    fontSize: 20,
    fontWeight: '700',
  },
  greeting: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.8)',
    fontWeight: '600',
  },
  userEmail: {
    fontSize: 13,
    color: 'white',
    fontWeight: '700',
    marginTop: 2,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: 'white',
    letterSpacing: -0.5,
  },
  headerButtons: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  requestsIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    position: 'relative',
  },
  requestsIconText: {
    fontSize: 20,
  },
  requestsBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#EF4444',
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
    borderWidth: 2,
    borderColor: '#8B5CF6',
  },
  requestsBadgeText: {
    color: 'white',
    fontSize: 11,
    fontWeight: '700',
  },
  logoutButton: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  logoutText: {
    color: 'white',
    fontWeight: '700',
    fontSize: 13,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyIcon: {
    fontSize: 80,
    marginBottom: 20,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 15,
    color: '#64748B',
    textAlign: 'center',
    paddingHorizontal: 40,
    lineHeight: 22,
  },
  section: {
    marginBottom: 24,
  },
  groupCard: {
    backgroundColor: 'white',
    padding: 20,
    borderRadius: 20,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  groupIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#F3E8FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  groupIconText: {
    fontSize: 28,
  },
  groupInfo: {
    flex: 1,
  },
  groupName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 6,
  },
  groupDetail: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 8,
    fontWeight: '600',
  },
  codeTag: {
    alignSelf: 'flex-start',
    backgroundColor: '#F3E8FF',
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  groupCode: {
    fontSize: 12,
    color: '#8B5CF6',
    fontWeight: '800',
    letterSpacing: 1,
  },
  arrow: {
    fontSize: 24,
    color: '#CBD5E1',
    marginLeft: 12,
    fontWeight: '700',
  },
  actionButtons: {
    gap: 14,
    marginTop: 8,
  },
  actionButton: {
    backgroundColor: '#8B5CF6',
    padding: 20,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  joinButton: {
    backgroundColor: '#6366F1',
  },
  actionButtonIcon: {
    color: 'white',
    fontSize: 20,
    fontWeight: '700',
  },
  actionButtonText: {
    color: 'white',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: 'white',
    borderRadius: 24,
    padding: 28,
    width: '100%',
    maxWidth: 400,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },
  modalTitle: {
    fontSize: 26,
    fontWeight: '800',
    marginBottom: 24,
    color: '#1E293B',
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    marginBottom: 20,
    borderWidth: 2,
    borderColor: '#E2E8F0',
    color: '#1E293B',
  },
  switchContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    padding: 16,
    borderRadius: 12,
    marginBottom: 24,
    borderWidth: 2,
    borderColor: '#E2E8F0',
  },
  switchInfo: {
    flex: 1,
  },
  switchLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 4,
  },
  switchDescription: {
    fontSize: 13,
    color: '#64748B',
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#E2E8F0',
  },
  cancelButtonText: {
    color: '#64748B',
    fontWeight: '700',
    fontSize: 16,
  },
  saveButton: {
    flex: 1,
    backgroundColor: '#8B5CF6',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: 'white',
    fontWeight: '700',
    fontSize: 16,
  },
});
