# 💰 SplitEasy

A mobile bill-splitting application built with React Native, Expo, and Firebase. Split expenses with friends and track who owes what - similar to Splitwise.

## Features

- 🔐 User Authentication (Email/Password)
- 👥 Create and Join Groups with Shareable Codes
- 💸 Track Shared Expenses
- 📊 Automatic Split Calculations
- 🔔 Join Request Management (Admin Approval for Private Groups)
- 👤 User Profiles
- 🔄 Real-time Sync Across Devices
- 🔒 Screenshot Protection on Sensitive Screens
- 🎨 Beautiful Modern UI

## Tech Stack

- **React Native** - Mobile framework
- **Expo SDK 54** - Development platform
- **Firebase Authentication** - User login/signup
- **Firebase Firestore** - Real-time database
- **React Native Toast Message** - Notifications
- **Expo Screen Capture** - Screenshot protection

## Setup Instructions

### Prerequisites

- Node.js (v14 or higher)
- npm or yarn
- Expo Go app on your phone ([iOS](https://apps.apple.com/app/expo-go/id982107779) / [Android](https://play.google.com/store/apps/details?id=host.exp.exponent))

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/spliteasy.git
   cd spliteasy
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up Firebase**
   - Create a Firebase project at [Firebase Console](https://console.firebase.google.com/)
   - Enable Authentication (Email/Password)
   - Create a Firestore database (start in test mode)
   - Copy your Firebase config

4. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   
   Edit `.env` and add your Firebase credentials:
   ```
   EXPO_PUBLIC_FIREBASE_API_KEY=your_api_key
   EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
   EXPO_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
   EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=your_project_id.firebasestorage.app
   EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
   EXPO_PUBLIC_FIREBASE_APP_ID=your_app_id
   ```

5. **Update Firestore Security Rules**
   
   Go to Firebase Console > Firestore Database > Rules and paste:
   ```javascript
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId} {
         allow read: if request.auth != null;
         allow write: if request.auth.uid == userId;
       }
       
       match /groups/{groupId} {
         allow read: if request.auth.uid in resource.data.members || 
                        request.auth.uid in resource.data.pendingRequests;
         allow create: if request.auth != null;
         allow update: if request.auth.uid in resource.data.members;
       }
       
       match /groupRequests/{requestId} {
         allow read: if request.auth != null;
         allow create: if request.auth != null;
         allow update: if request.auth != null;
       }
     }
   }
   ```

### Running the App

1. **Start the development server**
   ```bash
   npx expo start
   ```

2. **Run on your device**
   - Open Expo Go app on your phone
   - Scan the QR code from the terminal
   - App loads in ~10 seconds

3. **Other options**
   ```bash
   npx expo start --web      # Run in web browser
   npx expo start --android  # Run on Android emulator
   npx expo start --ios      # Run on iOS simulator (Mac only)
   ```

## Project Structure

```
MyFirstApp/
├── App.js                    # Main entry point, navigation
├── AuthScreen.js             # Login/signup screen
├── GroupsScreen.js           # Home screen with groups list
├── GroupDetailScreen.js      # Individual group expenses view
├── ProfileScreen.js          # User profile editing
├── RequestsScreen.js         # Join request management
├── firebaseConfig.js         # Firebase initialization
├── userUtils.js              # Helper functions
├── .env                      # Environment variables (not committed)
├── .env.example              # Template for environment variables
├── package.json              # Dependencies
└── app.json                  # Expo configuration
```

## Key Features Explained

### Screenshot Protection
- Automatically blocks screenshots when viewing sensitive financial data (expenses, balances)
- Shows privacy overlay when app is in background
- Screenshots are allowed on non-sensitive screens (home, profile, requests)

### Real-time Sync
- Uses Firebase Firestore's `onSnapshot` listeners
- Changes appear instantly across all devices
- No manual refresh needed

### Group Management
- Create public or private groups
- Private groups require admin approval
- Each group has a unique shareable code
- Full request history (pending, approved, rejected, cancelled)

## Security Features

- ✅ Firebase Authentication
- ✅ Firestore Security Rules
- ✅ Environment variables for sensitive config
- ✅ Screenshot protection on sensitive screens
- ✅ Background privacy overlay
- ✅ Secure password storage

## Building for Production

To create production builds for app stores:

```bash
# Install EAS CLI
npm install -g eas-cli

# Login
eas login

# Configure
eas build:configure

# Build
eas build --platform android
eas build --platform ios
```

## Documentation

For detailed documentation including beginner's guide to React Native, Expo, and Firebase, open `PROJECT_DOCUMENTATION.html` in your browser.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

MIT License - feel free to use this project for learning or building your own apps.

## Support

For issues or questions, please open an issue on GitHub.

---

Built with ❤️ using React Native + Expo + Firebase
