import { useState, useEffect } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { collection, query, where, getDocs, doc, getDoc, updateDoc, arrayRemove, arrayUnion } from 'firebase/firestore';
import { auth, db } from './firebaseConfig';
import Toast from 'react-native-toast-message';
import { getColorForUser } from './userUtils';

export default function RequestsScreen({ onBack }) {
  const [loading, setLoading] = useState(true);
  const [receivedRequests, setReceivedRequests] = useState([]);
  const [sentRequests, setSentRequests] = useState([]);
  const [activeTab, setActiveTab] = useState('received');

  useEffect(() => {
    loadRequests();
  }, []);

  const loadRequests = async () => {
    setLoading(true);
    try {
      const userId = auth.currentUser.uid;

      // Load received requests (where user is the admin)
      const receivedQuery = query(
        collection(db, 'groupRequests'),
        where('groupAdminId', '==', userId)
      );
      const receivedSnapshot = await getDocs(receivedQuery);

      const received = [];
      for (const requestDoc of receivedSnapshot.docs) {
        const requestData = requestDoc.data();
        const userDoc = await getDoc(doc(db, 'users', requestData.userId));

        received.push({
          id: requestDoc.id,
          ...requestData,
          userName: userDoc.exists() ? userDoc.data().name : 'Unknown',
          userEmail: requestData.userEmail,
        });
      }

      // Sort by date, newest first
      received.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      setReceivedRequests(received);

      // Load sent requests (where user is the requester)
      const sentQuery = query(
        collection(db, 'groupRequests'),
        where('userId', '==', userId)
      );
      const sentSnapshot = await getDocs(sentQuery);

      const sent = sentSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      setSentRequests(sent);

    } catch (error) {
      console.error('Error loading requests:', error);
      Toast.show({
        type: 'error',
        text1: 'Failed to load requests',
        position: 'bottom',
      });
    } finally {
      setLoading(false);
    }
  };

  const approveRequest = async (requestId, groupId, userId) => {
    try {
      const userDoc = await getDoc(doc(db, 'users', userId));
      const userEmail = userDoc.exists() ? userDoc.data().email : '';

      // Update group - add member and remove from pending
      await updateDoc(doc(db, 'groups', groupId), {
        members: arrayUnion(userId),
        memberEmails: arrayUnion(userEmail),
        pendingRequests: arrayRemove(userId)
      });

      // Update request status
      await updateDoc(doc(db, 'groupRequests', requestId), {
        status: 'approved',
        updatedAt: new Date().toISOString(),
        approvedBy: auth.currentUser.uid
      });

      Toast.show({
        type: 'success',
        text1: 'Request Approved! ✅',
        position: 'bottom',
      });

      // Reload requests
      loadRequests();
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Failed to approve request',
        position: 'bottom',
      });
    }
  };

  const rejectRequest = async (requestId, groupId, userId) => {
    try {
      // Update group - remove from pending
      await updateDoc(doc(db, 'groups', groupId), {
        pendingRequests: arrayRemove(userId)
      });

      // Update request status
      await updateDoc(doc(db, 'groupRequests', requestId), {
        status: 'rejected',
        updatedAt: new Date().toISOString(),
        rejectedBy: auth.currentUser.uid
      });

      Toast.show({
        type: 'success',
        text1: 'Request Rejected',
        position: 'bottom',
      });

      // Reload requests
      loadRequests();
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Failed to reject request',
        position: 'bottom',
      });
    }
  };

  const cancelRequest = async (requestId, groupId) => {
    try {
      // Update group - remove from pending
      await updateDoc(doc(db, 'groups', groupId), {
        pendingRequests: arrayRemove(auth.currentUser.uid)
      });

      // Update request status (don't delete, just mark as cancelled)
      await updateDoc(doc(db, 'groupRequests', requestId), {
        status: 'cancelled',
        updatedAt: new Date().toISOString()
      });

      Toast.show({
        type: 'success',
        text1: 'Request Cancelled',
        position: 'bottom',
      });

      // Reload requests
      loadRequests();
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Failed to cancel request',
        position: 'bottom',
      });
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} style={styles.backButton}>
            <Text style={styles.backText}>‹ Back</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Requests</Text>
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#8B5CF6" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backButton}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Requests</Text>
      </View>

      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'received' && styles.activeTab]}
          onPress={() => setActiveTab('received')}
        >
          <Text style={[styles.tabText, activeTab === 'received' && styles.activeTabText]}>
            Received ({receivedRequests.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'sent' && styles.activeTab]}
          onPress={() => setActiveTab('sent')}
        >
          <Text style={[styles.tabText, activeTab === 'sent' && styles.activeTabText]}>
            Sent ({sentRequests.length})
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {activeTab === 'received' ? (
          receivedRequests.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>📭</Text>
              <Text style={styles.emptyTitle}>No Received Requests</Text>
              <Text style={styles.emptyText}>
                When someone requests to join your private groups, they'll appear here
              </Text>
            </View>
          ) : (
            receivedRequests.map((request) => {
              const userColor = getColorForUser(request.userId);
              const isPending = request.status === 'pending';

              return (
                <View key={request.id} style={[
                  styles.requestCard,
                  !isPending && styles.requestCardResolved
                ]}>
                  <View style={[styles.avatar, { backgroundColor: userColor + '20', borderColor: userColor }]}>
                    <Text style={[styles.avatarText, { color: userColor }]}>
                      {request.userName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.requestInfo}>
                    <Text style={styles.requestName}>{request.userName}</Text>
                    <Text style={styles.requestEmail}>{request.userEmail}</Text>
                    <Text style={styles.requestGroup}>{request.groupName}</Text>
                    <View style={styles.statusRow}>
                      {request.status === 'pending' && <Text style={styles.statusPending}>⏳ Pending</Text>}
                      {request.status === 'approved' && <Text style={styles.statusApproved}>✅ Approved</Text>}
                      {request.status === 'rejected' && <Text style={styles.statusRejected}>❌ Rejected</Text>}
                      <Text style={styles.requestDate}>
                        {new Date(request.createdAt).toLocaleDateString()}
                      </Text>
                    </View>
                  </View>
                  {isPending && (
                    <View style={styles.requestActions}>
                      <TouchableOpacity
                        style={styles.approveButton}
                        onPress={() => approveRequest(request.id, request.groupId, request.userId)}
                      >
                        <Text style={styles.approveButtonText}>✓</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.rejectButton}
                        onPress={() => rejectRequest(request.id, request.groupId, request.userId)}
                      >
                        <Text style={styles.rejectButtonText}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })
          )
        ) : (
          sentRequests.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>📤</Text>
              <Text style={styles.emptyTitle}>No Requests</Text>
              <Text style={styles.emptyText}>
                Your join requests to private groups will appear here
              </Text>
            </View>
          ) : (
            sentRequests.map((request) => {
              const isPending = request.status === 'pending';

              return (
                <View key={request.id} style={[
                  styles.sentCard,
                  !isPending && styles.sentCardResolved
                ]}>
                  <View style={styles.sentInfo}>
                    <Text style={styles.sentGroupName}>{request.groupName}</Text>
                    <View style={styles.statusRow}>
                      {request.status === 'pending' && <Text style={styles.statusPending}>⏳ Pending</Text>}
                      {request.status === 'approved' && <Text style={styles.statusApproved}>✅ Approved</Text>}
                      {request.status === 'rejected' && <Text style={styles.statusRejected}>❌ Rejected</Text>}
                      {request.status === 'cancelled' && <Text style={styles.statusCancelled}>🚫 Cancelled</Text>}
                      <Text style={styles.requestDate}>
                        {new Date(request.createdAt).toLocaleDateString()}
                      </Text>
                    </View>
                  </View>
                  {isPending && (
                    <TouchableOpacity
                      style={styles.cancelButton}
                      onPress={() => cancelRequest(request.id, request.groupId)}
                    >
                      <Text style={styles.cancelButtonText}>Cancel</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })
          )
        )}
      </ScrollView>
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
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  backButton: {
    marginBottom: 12,
  },
  backText: {
    color: 'white',
    fontSize: 24,
    fontWeight: '700',
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: 'white',
    letterSpacing: -0.5,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: 'white',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  tab: {
    flex: 1,
    paddingVertical: 16,
    alignItems: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  activeTab: {
    borderBottomColor: '#8B5CF6',
  },
  tabText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#64748B',
  },
  activeTabText: {
    color: '#8B5CF6',
    fontWeight: '700',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
  },
  emptyIcon: {
    fontSize: 64,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    paddingHorizontal: 40,
    lineHeight: 20,
  },
  requestCard: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  requestCardResolved: {
    opacity: 0.7,
    backgroundColor: '#F8FAFC',
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '700',
  },
  requestInfo: {
    flex: 1,
  },
  requestName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 2,
  },
  requestEmail: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 4,
  },
  requestGroup: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
    marginBottom: 6,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusPending: {
    fontSize: 12,
    color: '#F59E0B',
    fontWeight: '700',
  },
  statusApproved: {
    fontSize: 12,
    color: '#10B981',
    fontWeight: '700',
  },
  statusRejected: {
    fontSize: 12,
    color: '#EF4444',
    fontWeight: '700',
  },
  statusCancelled: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '700',
  },
  requestDate: {
    fontSize: 11,
    color: '#94A3B8',
  },
  requestActions: {
    flexDirection: 'row',
    gap: 8,
  },
  approveButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  approveButtonText: {
    color: 'white',
    fontSize: 20,
    fontWeight: '700',
  },
  rejectButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
  },
  rejectButtonText: {
    color: 'white',
    fontSize: 20,
    fontWeight: '700',
  },
  sentCard: {
    backgroundColor: 'white',
    padding: 20,
    borderRadius: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sentCardResolved: {
    opacity: 0.7,
    backgroundColor: '#F8FAFC',
  },
  sentInfo: {
    flex: 1,
  },
  sentGroupName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 6,
  },
  cancelButton: {
    backgroundColor: '#FEE2E2',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#FECACA',
  },
  cancelButtonText: {
    color: '#DC2626',
    fontSize: 14,
    fontWeight: '700',
  },
});
