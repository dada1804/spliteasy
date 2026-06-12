import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebaseConfig';

// Cache for user data
const userCache = {};

export async function getUserName(userId) {
  // Check cache first
  if (userCache[userId]) {
    return userCache[userId];
  }

  try {
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (userDoc.exists()) {
      const name = userDoc.data().name;
      userCache[userId] = name;
      return name;
    }
  } catch (error) {
    console.error('Error fetching user name:', error);
  }

  return null;
}

export async function getUserNameByEmail(email) {
  // For now, return email - we'll enhance this later if needed
  return email;
}

// Generate a color based on string (for duplicate names)
export function getColorForUser(identifier) {
  const colors = [
    '#8B5CF6', // purple
    '#EC4899', // pink
    '#F59E0B', // amber
    '#10B981', // green
    '#3B82F6', // blue
    '#EF4444', // red
    '#6366F1', // indigo
    '#14B8A6', // teal
  ];

  let hash = 0;
  for (let i = 0; i < identifier.length; i++) {
    hash = identifier.charCodeAt(i) + ((hash << 5) - hash);
  }

  return colors[Math.abs(hash) % colors.length];
}
