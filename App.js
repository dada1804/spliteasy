import { useState, useEffect } from 'react';
import { AppState, View, StyleSheet, Text } from 'react-native';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebaseConfig';
import * as ScreenCapture from 'expo-screen-capture';
import AuthScreen from './AuthScreen';
import GroupsScreen from './GroupsScreen';
import GroupDetailScreen from './GroupDetailScreen';
import ProfileScreen from './ProfileScreen';
import RequestsScreen from './RequestsScreen';
import Toast from 'react-native-toast-message';

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [showProfile, setShowProfile] = useState(false);
  const [showRequests, setShowRequests] = useState(false);
  const [isAppInBackground, setIsAppInBackground] = useState(false);

  // Prevent screenshots only on screens with sensitive financial data
  useEffect(() => {
    const activateScreenshotProtection = async () => {
      // Only prevent screenshots when viewing group details (expenses, balances)
      if (user && selectedGroup) {
        try {
          await ScreenCapture.preventScreenCaptureAsync();
        } catch (error) {
          console.log('Screenshot protection not available on this platform');
        }
      } else {
        // Allow screenshots on: login, groups list, profile, requests
        try {
          await ScreenCapture.allowScreenCaptureAsync();
        } catch (error) {
          console.log('Screenshot protection not available on this platform');
        }
      }
    };

    activateScreenshotProtection();
  }, [user, selectedGroup]);

  // Detect when app goes to background to show privacy overlay (only on sensitive screens)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'background' || nextAppState === 'inactive') {
        // Only show overlay if viewing sensitive data (group details with expenses)
        if (selectedGroup) {
          setIsAppInBackground(true);
        }
      } else if (nextAppState === 'active') {
        setIsAppInBackground(false);
      }
    });

    return () => {
      subscription.remove();
    };
  }, [selectedGroup]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  if (loading) {
    return null;
  }

  let content;
  if (!user) {
    content = <AuthScreen onAuthSuccess={() => setUser(auth.currentUser)} />;
  } else if (showProfile) {
    content = <ProfileScreen onBack={() => setShowProfile(false)} />;
  } else if (showRequests) {
    content = <RequestsScreen onBack={() => setShowRequests(false)} />;
  } else if (selectedGroup) {
    content = <GroupDetailScreen group={selectedGroup} onBack={() => setSelectedGroup(null)} />;
  } else {
    content = <GroupsScreen
      onSelectGroup={setSelectedGroup}
      onShowProfile={() => setShowProfile(true)}
      onShowRequests={() => setShowRequests(true)}
    />;
  }

  return (
    <>
      {content}
      <Toast />
      {isAppInBackground && user && (
        <View style={styles.privacyOverlay}>
          <View style={styles.privacyContent}>
            <Text style={styles.privacyIcon}>🔒</Text>
            <Text style={styles.privacyText}>SplitEasy</Text>
          </View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  privacyOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
  privacyContent: {
    alignItems: 'center',
  },
  privacyIcon: {
    fontSize: 80,
    marginBottom: 20,
  },
  privacyText: {
    fontSize: 32,
    fontWeight: '900',
    color: 'white',
    letterSpacing: -0.5,
  },
});
