import { StatusBar } from 'expo-status-bar';
import { useState, useEffect } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, TextInput, ScrollView, Modal, Alert } from 'react-native';
import { collection, addDoc, query, where, onSnapshot, orderBy, doc, getDoc, updateDoc, arrayRemove, arrayUnion } from 'firebase/firestore';
import { auth, db } from './firebaseConfig';
import Toast from 'react-native-toast-message';
import { getUserName, getColorForUser } from './userUtils';

export default function GroupDetailScreen({ group: initialGroup, onBack }) {
  const [group, setGroup] = useState(initialGroup);
  const [expenses, setExpenses] = useState([]);
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expensePayer, setExpensePayer] = useState('');
  const [userNames, setUserNames] = useState({});
  const [showTimeline, setShowTimeline] = useState(false);
  const [showPendingRequests, setShowPendingRequests] = useState(false);
  const [pendingUsers, setPendingUsers] = useState([]);

  // Listen to group updates in real-time
  useEffect(() => {
    const groupRef = doc(db, 'groups', initialGroup.id);
    const unsubscribe = onSnapshot(groupRef, (docSnapshot) => {
      if (docSnapshot.exists()) {
        setGroup({
          id: docSnapshot.id,
          ...docSnapshot.data()
        });
      }
    });

    return () => unsubscribe();
  }, [initialGroup.id]);

  // Fetch user names for all members and pending users
  useEffect(() => {
    async function fetchUserNames() {
      const names = {};
      const allUserIds = [...group.members];

      // Add pending request user IDs
      if (group.pendingRequests && group.pendingRequests.length > 0) {
        allUserIds.push(...group.pendingRequests);
      }

      for (const memberId of allUserIds) {
        const name = await getUserName(memberId);
        if (name) {
          names[memberId] = name;
        }
      }
      setUserNames(names);
    }
    fetchUserNames();
  }, [group.members, group.pendingRequests]);

  // Fetch pending user details
  useEffect(() => {
    if (group.pendingRequests && group.pendingRequests.length > 0) {
      const fetchPendingUsers = async () => {
        const users = [];
        for (const userId of group.pendingRequests) {
          const userDoc = await getDoc(doc(db, 'users', userId));
          if (userDoc.exists()) {
            users.push({
              id: userId,
              ...userDoc.data()
            });
          }
        }
        setPendingUsers(users);
      };
      fetchPendingUsers();
    } else {
      setPendingUsers([]);
    }
  }, [group.pendingRequests]);

  useEffect(() => {
    const expensesRef = collection(db, 'expenses');
    const q = query(
      expensesRef,
      where('groupId', '==', group.id),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const expensesData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setExpenses(expensesData);
    });

    return () => unsubscribe();
  }, [group.id]);

  const approveRequest = async (userId) => {
    try {
      const userDoc = await getDoc(doc(db, 'users', userId));
      const userEmail = userDoc.exists() ? userDoc.data().email : '';

      await updateDoc(doc(db, 'groups', group.id), {
        members: arrayUnion(userId),
        memberEmails: arrayUnion(userEmail),
        pendingRequests: arrayRemove(userId)
      });

      Toast.show({
        type: 'success',
        text1: 'Request Approved! ✅',
        text2: `${userNames[userId]} joined the group`,
        position: 'bottom',
      });
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Failed to approve request',
        position: 'bottom',
      });
    }
  };

  const rejectRequest = async (userId) => {
    try {
      await updateDoc(doc(db, 'groups', group.id), {
        pendingRequests: arrayRemove(userId)
      });

      Toast.show({
        type: 'success',
        text1: 'Request Rejected',
        position: 'bottom',
      });
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Failed to reject request',
        position: 'bottom',
      });
    }
  };

  const addExpense = async () => {
    if (!expenseDesc.trim() || !expenseAmount || !expensePayer) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    try {
      const amount = parseFloat(expenseAmount);
      const splitAmount = amount / group.members.length;

      await addDoc(collection(db, 'expenses'), {
        groupId: group.id,
        description: expenseDesc.trim(),
        amount: amount,
        paidBy: expensePayer,
        paidByName: userNames[expensePayer] || 'Unknown',
        splitAmount: splitAmount,
        createdAt: new Date().toISOString(),
        createdBy: auth.currentUser.uid,
        createdByName: userNames[auth.currentUser.uid] || 'You'
      });

      Toast.show({
        type: 'success',
        text1: 'Expense Added! ✅',
        text2: `₹${amount.toFixed(2)} - ${expenseDesc.trim()}`,
        position: 'bottom',
      });

      setExpenseDesc('');
      setExpenseAmount('');
      setExpensePayer('');
      setShowAddExpense(false);
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Failed to add expense',
        position: 'bottom',
      });
    }
  };

  const calculateBalances = () => {
    const balances = {};
    group.members.forEach(memberId => {
      balances[memberId] = 0;
    });

    expenses.forEach(expense => {
      let payerId = expense.paidBy;

      // Handle old expenses that have email instead of userId
      if (payerId && payerId.includes('@')) {
        const memberIndex = group.memberEmails?.indexOf(payerId);
        if (memberIndex !== -1 && group.members[memberIndex]) {
          payerId = group.members[memberIndex];
        }
      }

      if (balances[payerId] !== undefined) {
        balances[payerId] += expense.amount;
      }

      group.members.forEach(memberId => {
        balances[memberId] -= expense.splitAmount;
      });
    });

    return balances;
  };

  const getSettlements = () => {
    const balances = calculateBalances();
    const settlements = [];

    const creditors = Object.entries(balances).filter(([_, amount]) => amount > 0.01);
    const debtors = Object.entries(balances).filter(([_, amount]) => amount < -0.01);

    creditors.forEach(([creditor, creditAmount]) => {
      debtors.forEach(([debtor, debtAmount]) => {
        if (creditAmount > 0.01 && Math.abs(debtAmount) > 0.01) {
          const settleAmount = Math.min(creditAmount, Math.abs(debtAmount));
          settlements.push({
            from: debtor,
            to: creditor,
            amount: settleAmount
          });
          balances[creditor] -= settleAmount;
          balances[debtor] += settleAmount;
          creditAmount -= settleAmount;
        }
      });
    });

    return settlements;
  };

  const settlements = getSettlements();

  // Helper to get display name
  const getDisplayName = (userIdOrEmail) => {
    if (!userIdOrEmail) return 'Unknown';

    // Check if it's the current user
    if (userIdOrEmail === auth.currentUser.uid) return 'You';
    if (userIdOrEmail === auth.currentUser.email) return 'You';

    // Check if we have the name in cache
    if (userNames[userIdOrEmail]) return userNames[userIdOrEmail];

    // If it looks like an email, try to find the userId
    if (userIdOrEmail.includes('@')) {
      const memberIndex = group.memberEmails?.indexOf(userIdOrEmail);
      if (memberIndex !== -1 && group.members[memberIndex]) {
        const userId = group.members[memberIndex];
        return userNames[userId] || userIdOrEmail.split('@')[0];
      }
      return userIdOrEmail.split('@')[0]; // Return email name part
    }

    return userNames[userIdOrEmail] || 'Loading...';
  };

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backButton}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <View style={styles.headerInfo}>
          <Text style={styles.title}>{group.name}</Text>
          <View style={styles.subtitleRow}>
            <Text style={styles.subtitle}>{group.members.length} members</Text>
            {group.isPrivate && (
              <View style={styles.privateBadge}>
                <Text style={styles.privateBadgeText}>🔒 Private</Text>
              </View>
            )}
          </View>
        </View>
        <View style={styles.headerButtons}>
          {group.createdBy === auth.currentUser.uid && pendingUsers.length > 0 && (
            <TouchableOpacity style={styles.pendingButton} onPress={() => setShowPendingRequests(true)}>
              <Text style={styles.pendingButtonText}>👥</Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{pendingUsers.length}</Text>
              </View>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.timelineButton} onPress={() => setShowTimeline(true)}>
            <Text style={styles.timelineButtonText}>📊</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Expenses Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>📝 Expenses ({expenses.length})</Text>
            <TouchableOpacity style={styles.addButton} onPress={() => setShowAddExpense(true)}>
              <Text style={styles.addButtonText}>+ Add</Text>
            </TouchableOpacity>
          </View>

          {expenses.length === 0 ? (
            <Text style={styles.emptyText}>No expenses yet</Text>
          ) : (
            expenses.map(expense => (
              <View key={expense.id} style={styles.expenseCard}>
                <View style={styles.expenseHeader}>
                  <Text style={styles.expenseDesc}>{expense.description}</Text>
                  <Text style={styles.expenseAmount}>₹{expense.amount.toFixed(2)}</Text>
                </View>
                <Text style={styles.expenseDetail}>
                  Paid by {expense.paidByName || getDisplayName(expense.paidBy)} • {new Date(expense.createdAt).toLocaleDateString()}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Balances Section */}
        {expenses.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>💳 Who Owes Whom</Text>

            {settlements.length === 0 ? (
              <View style={styles.settledCard}>
                <Text style={styles.settledText}>✅ All settled up!</Text>
              </View>
            ) : (
              settlements.map((settlement, index) => (
                <View key={index} style={styles.settlementCard}>
                  <Text style={styles.settlementText}>
                    <Text style={styles.personBold}>{getDisplayName(settlement.from)}</Text> owes{' '}
                    <Text style={styles.personBold}>{getDisplayName(settlement.to)}</Text>
                  </Text>
                  <Text style={styles.settlementAmount}>₹{settlement.amount.toFixed(2)}</Text>
                </View>
              ))
            )}
          </View>
        )}

        {/* Members Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>👥 Members</Text>
          {group.members.map((memberId, index) => {
            const memberName = getDisplayName(memberId);
            const memberColor = getColorForUser(memberId);
            return (
              <View key={index} style={styles.memberItem}>
                <View style={[styles.memberAvatar, { backgroundColor: memberColor + '20', borderColor: memberColor }]}>
                  <Text style={[styles.memberAvatarText, { color: memberColor }]}>
                    {memberName.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.memberEmail}>{memberName}</Text>
                {memberId === auth.currentUser.uid && (
                  <View style={styles.youBadge}>
                    <Text style={styles.youText}>You</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Add Expense Modal */}
      <Modal visible={showAddExpense} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Add Expense</Text>

            <TextInput
              style={styles.input}
              placeholder="Description (e.g., Dinner)"
              value={expenseDesc}
              onChangeText={setExpenseDesc}
            />

            <TextInput
              style={styles.input}
              placeholder="Amount"
              value={expenseAmount}
              onChangeText={setExpenseAmount}
              keyboardType="decimal-pad"
            />

            <Text style={styles.inputLabel}>Who paid?</Text>
            <ScrollView style={styles.peopleSelector}>
              {group.members.map((memberId, index) => {
                const memberName = getDisplayName(memberId);
                const memberColor = getColorForUser(memberId);
                return (
                  <TouchableOpacity
                    key={index}
                    style={[
                      styles.personOption,
                      expensePayer === memberId && styles.personOptionSelected
                    ]}
                    onPress={() => setExpensePayer(memberId)}
                  >
                    <View style={[styles.personOptionAvatar, { backgroundColor: memberColor + '20', borderColor: memberColor }]}>
                      <Text style={[styles.personOptionAvatarText, { color: memberColor }]}>
                        {memberName.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <Text style={[
                      styles.personOptionText,
                      expensePayer === memberId && styles.personOptionTextSelected
                    ]}>
                      {memberName}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.modalButtons}>
              <TouchableOpacity style={styles.cancelButton} onPress={() => {
                setShowAddExpense(false);
                setExpenseDesc('');
                setExpenseAmount('');
                setExpensePayer('');
              }}>
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveButton} onPress={addExpense}>
                <Text style={styles.saveButtonText}>Add</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Activity Timeline Modal */}
      <Modal visible={showTimeline} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '80%' }]}>
            <View style={styles.timelineHeader}>
              <Text style={styles.modalTitle}>Activity Timeline</Text>
              <TouchableOpacity onPress={() => setShowTimeline(false)}>
                <Text style={styles.closeButton}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {expenses.length === 0 ? (
                <Text style={styles.emptyText}>No activity yet</Text>
              ) : (
                expenses.map((expense, index) => (
                  <View key={expense.id} style={styles.timelineItem}>
                    <View style={styles.timelineDot} />
                    {index < expenses.length - 1 && <View style={styles.timelineLine} />}
                    <View style={styles.timelineContent}>
                      <Text style={styles.timelineTitle}>{expense.description}</Text>
                      <Text style={styles.timelineAmount}>₹{expense.amount.toFixed(2)}</Text>
                      <Text style={styles.timelineDetail}>
                        {expense.paidByName || getDisplayName(expense.paidBy)} paid • {
                          new Date(expense.createdAt).toLocaleString('en-IN', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })
                        }
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Pending Requests Modal */}
      <Modal visible={showPendingRequests} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '70%' }]}>
            <View style={styles.timelineHeader}>
              <Text style={styles.modalTitle}>Pending Requests</Text>
              <TouchableOpacity onPress={() => setShowPendingRequests(false)}>
                <Text style={styles.closeButton}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {pendingUsers.length === 0 ? (
                <Text style={styles.emptyText}>No pending requests</Text>
              ) : (
                pendingUsers.map((user) => {
                  const userColor = getColorForUser(user.id);
                  return (
                    <View key={user.id} style={styles.pendingRequestCard}>
                      <View style={[styles.pendingAvatar, { backgroundColor: userColor + '20', borderColor: userColor }]}>
                        <Text style={[styles.pendingAvatarText, { color: userColor }]}>
                          {user.name.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={styles.pendingInfo}>
                        <Text style={styles.pendingName}>{user.name}</Text>
                        <Text style={styles.pendingEmail}>{user.email}</Text>
                      </View>
                      <View style={styles.pendingActions}>
                        <TouchableOpacity
                          style={styles.approveButton}
                          onPress={() => approveRequest(user.id)}
                        >
                          <Text style={styles.approveButtonText}>✓</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.rejectButton}
                          onPress={() => rejectRequest(user.id)}
                        >
                          <Text style={styles.rejectButtonText}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  header: {
    backgroundColor: '#8B5CF6',
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  backButton: {
    marginBottom: 12,
  },
  backText: {
    color: 'white',
    fontSize: 24,
    fontWeight: '700',
  },
  headerInfo: {
    flex: 1,
    marginLeft: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: 'white',
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  subtitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.8)',
  },
  privateBadge: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  privateBadgeText: {
    fontSize: 11,
    color: 'white',
    fontWeight: '600',
  },
  headerButtons: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  pendingButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  pendingButtonText: {
    fontSize: 20,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#EF4444',
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#8B5CF6',
  },
  badgeText: {
    color: 'white',
    fontSize: 11,
    fontWeight: '700',
  },
  timelineButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  timelineButtonText: {
    fontSize: 20,
  },
  content: {
    flex: 1,
    padding: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
  },
  addButton: {
    backgroundColor: '#5C6BC0',
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  addButtonText: {
    color: 'white',
    fontWeight: '600',
    fontSize: 14,
  },
  emptyText: {
    color: '#999',
    fontStyle: 'italic',
    textAlign: 'center',
    padding: 20,
  },
  expenseCard: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  expenseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  expenseDesc: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  expenseAmount: {
    fontSize: 18,
    fontWeight: '700',
    color: '#5C6BC0',
  },
  expenseDetail: {
    fontSize: 13,
    color: '#666',
  },
  settlementCard: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderLeftWidth: 4,
    borderLeftColor: '#FF7043',
  },
  settlementText: {
    fontSize: 15,
    color: '#333',
    flex: 1,
  },
  personBold: {
    fontWeight: '700',
    color: '#333',
  },
  settlementAmount: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FF7043',
  },
  settledCard: {
    backgroundColor: '#C8E6C9',
    padding: 20,
    borderRadius: 12,
    alignItems: 'center',
  },
  settledText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2E7D32',
  },
  memberItem: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  memberAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
  },
  memberAvatarText: {
    fontSize: 18,
    fontWeight: '700',
  },
  memberEmail: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
    flex: 1,
  },
  youBadge: {
    backgroundColor: '#8B5CF6',
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  youText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 20,
    color: '#333',
  },
  input: {
    backgroundColor: '#f5f5f5',
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  inputLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
    marginTop: 4,
  },
  peopleSelector: {
    maxHeight: 200,
    marginBottom: 20,
  },
  personOption: {
    backgroundColor: '#f5f5f5',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: '#ddd',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  personOptionSelected: {
    backgroundColor: '#F3E8FF',
    borderColor: '#8B5CF6',
  },
  personOptionAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
  },
  personOptionAvatarText: {
    fontSize: 16,
    fontWeight: '700',
  },
  personOptionText: {
    color: '#666',
    fontWeight: '600',
    flex: 1,
  },
  personOptionTextSelected: {
    color: '#8B5CF6',
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  cancelButtonText: {
    color: '#666',
    fontWeight: '600',
    fontSize: 16,
  },
  saveButton: {
    flex: 1,
    backgroundColor: '#5C6BC0',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveButtonText: {
    color: 'white',
    fontWeight: '600',
    fontSize: 16,
  },
  timelineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  closeButton: {
    fontSize: 24,
    color: '#64748B',
    fontWeight: '700',
  },
  timelineItem: {
    flexDirection: 'row',
    marginBottom: 20,
    position: 'relative',
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#8B5CF6',
    marginRight: 16,
    marginTop: 4,
    zIndex: 2,
  },
  timelineLine: {
    position: 'absolute',
    left: 5,
    top: 16,
    bottom: -20,
    width: 2,
    backgroundColor: '#E2E8F0',
  },
  timelineContent: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  timelineTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 6,
  },
  timelineAmount: {
    fontSize: 20,
    fontWeight: '800',
    color: '#8B5CF6',
    marginBottom: 8,
  },
  timelineDetail: {
    fontSize: 13,
    color: '#64748B',
  },
  pendingRequestCard: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 12,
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
  pendingAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
  },
  pendingAvatarText: {
    fontSize: 20,
    fontWeight: '700',
  },
  pendingInfo: {
    flex: 1,
  },
  pendingName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 2,
  },
  pendingEmail: {
    fontSize: 13,
    color: '#64748B',
  },
  pendingActions: {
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
});
