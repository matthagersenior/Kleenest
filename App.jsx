import React, { useState, useEffect, useCallback } from 'react';
import { initializeApp, setLogLevel } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, doc, setDoc, onSnapshot, query, addDoc } from 'firebase/firestore';
import initializeFirebaseFromEnv, { getUserDocRef, getPublicCollectionRef } from './src/firebase.js';

// Extracted presentational components
import StatCard from './src/components/StatCard.jsx';
import FilterButton from './src/components/FilterButton.jsx';
import RestroomListItem from './src/components/RestroomListItem.jsx';
import ReviewItem from './src/components/ReviewItem.jsx';

// Load Tailwind CSS for styling
const TailwindScript = () => (
    <script src="https://cdn.tailwindcss.com"></script>
);

// --- 1. FIREBASE INITIALIZATION AND UTILITIES ---

// Mandatory global variables (used by the runtime environment)
// DO NOT EDIT THESE. They are provided by the canvas environment.
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : null;
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

// Global Firebase service instances (will be populated on init)
let db = null;
let auth = null;

// Firestore helper functions are provided by src/firebase.js and operate on the `db` instance and `appId`.

// Mock Data (Used until real Firestore data is streamed)
const mockRestroomData = [
    { id: 'r1', name: 'Clean Spot Cafe', address: '456 Main St', rating: 4.8, distance: '0.2 mi', isPremium: true, accessible: true, changing: true, amenities: ['Soap', 'Paper Towels', 'Hand Dryer'] },
    { id: 'r2', name: 'Public Library West', address: '100 Elm St', rating: 3.5, distance: '0.5 mi', isPremium: false, accessible: true, changing: false, amenities: ['Soap', 'Air Dryer'] },
    { id: 'r3', name: 'Transit Center Rest Area', address: '789 Oak Ave', rating: 2.1, distance: '1.1 mi', isPremium: false, accessible: false, changing: false, amenities: ['Soap'] },
];

const initialProfile = {
    name: 'Traveler Joe',
    isBusinessUser: false, // Set this to true to test the Business Dashboard
    points: 150,
    badges: ['First Check-in', '5-Star Reviewer'],
    subscriptionLevel: 'Free',
    preferredLocations: ['r1'],
};


// --- 2. CORE LAYOUT COMPONENTS (Tabs and Navigation) ---

const BottomNav = ({ currentTab, setTab, isBusinessUser }) => {
    const tabs = [
        { id: 'Home', icon: '🏠' },
        { id: 'Maps', icon: '🗺️' },
        { id: 'Details', icon: '🧼' },
        { id: 'Profile', icon: '👤' },
    ];

    if (isBusinessUser) {
        tabs.push({ id: 'Business', icon: '📈' });
    }

    return (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 shadow-2xl flex justify-around p-2 z-50 md:hidden">
            {tabs.map(tab => (
                <button
                    key={tab.id}
                    onClick={() => setTab(tab.id)}
                    className={`flex flex-col items-center p-2 rounded-xl transition duration-200 ${
                        currentTab === tab.id
                            ? 'text-green-600 bg-green-50'
                            : 'text-gray-500 hover:text-green-500 hover:bg-gray-100'
                    }`}
                >
                    <span className="text-xl">{tab.icon}</span>
                    <span className="text-xs mt-1 font-medium">{tab.id}</span>
                </button>
            ))}
        </div>
    );
};

// Desktop navigation button component
const DesktopNavButton = ({ id, currentTab, setTab, icon }) => (
    <button
        onClick={() => setTab(id)}
        className={`flex items-center space-x-2 py-2 px-4 rounded-xl transition duration-200 text-lg font-medium ${
            currentTab === id
                ? 'text-white bg-green-600 shadow-lg'
                : 'text-gray-600 hover:text-green-600 hover:bg-gray-100'
        }`}
    >
        <span className="text-xl">{icon}</span>
        <span>{id}</span>
    </button>
);

const LoadingScreen = ({ message, bgColor = "bg-gray-100", textColor = "text-gray-600" }) => (
    <div className={`flex flex-col items-center justify-center min-h-screen ${bgColor}`}>
        <div className="animate-spin rounded-full h-16 w-16 border-t-4 border-b-4 border-green-500"></div>
        <p className={`mt-4 text-xl font-semibold ${textColor}`}>{message}</p>
    </div>
);


// --- 3. TAB IMPLEMENTATIONS ---

// --- 3.1. Home Tab ---
const HomeTab = ({ profile }) => (
    <div className="space-y-6">
        <h2 className="text-4xl font-extrabold text-green-700">Welcome back, {profile.name}!</h2>
        <div className="grid grid-cols-2 gap-4">
            <StatCard icon="⭐" label="Your Rating" value="4.7" />
            <StatCard icon="🏅" label="Your Points" value={profile.points} />
            <StatCard icon="✨" label="Cleanest Visited" value="12" />
            <StatCard icon="🎯" label="Next Badge" value="Reviewer Pro" />
        </div>
        
        <AnnouncementCard title="Featured Promotion" content="Get 10% off at Clean Spot Cafe when you check in!" bgColor="bg-blue-50" />
        
        <h3 className="text-xl font-semibold text-gray-700 pt-4">Community Activity</h3>
        <ActivityFeedItem user="JaneD" action="left a 5-star review at Transit Hub" />
        <ActivityFeedItem user="MikeB" action="earned the 'Eco Warrior' badge!" />
    </div>
);

// StatCard extracted to src/components/StatCard.jsx

const AnnouncementCard = ({ title, content, bgColor }) => (
    <div className={`p-4 rounded-xl shadow-md ${bgColor} border-l-4 border-green-500`}>
        <h4 className="font-bold text-lg text-gray-800">{title}</h4>
        <p className="text-sm text-gray-600">{content}</p>
    </div>
);

const ActivityFeedItem = ({ user, action }) => (
    <div className="flex items-start space-x-3 p-3 bg-white rounded-lg shadow-sm">
        <span className="text-xl">💬</span>
        <p className="text-sm text-gray-700">
            <span className="font-semibold text-green-600">{user}</span> {action}
        </p>
    </div>
);


// --- 3.2. Maps Tab ---
const MapsTab = ({ restrooms, selectRestroom, isPremiumUser }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [filterAccessible, setFilterAccessible] = useState(false);
    const [filterRating, setFilterRating] = useState(false); // Premium filter

    const filteredRestrooms = restrooms
        .filter(r => 
            (r.name.toLowerCase().includes(searchTerm.toLowerCase()) || r.address.toLowerCase().includes(searchTerm.toLowerCase())) &&
            (!filterAccessible || r.accessible) &&
            (!filterRating || r.rating >= 4.0) // Apply premium filter logic
        )
        // Sort by rating desc for the premium filter demo
        .sort((a, b) => (filterRating ? b.rating - a.rating : 0));

    const handleRatingFilterClick = () => {
        if (!isPremiumUser && !filterRating) {
            alert('This filter is only available for Premium Users!');
            return;
        }
        setFilterRating(!filterRating);
    };

    return (
        <div className="space-y-4">
            <h2 className="text-3xl font-bold text-gray-800">Find the Kleenest Spot</h2>
            
            {/* Simulated Map Placeholder */}
            <div className="bg-gray-200 h-64 rounded-xl shadow-inner flex items-center justify-center text-gray-600 font-semibold mb-4 border-4 border-gray-300">
                🗺️ Interactive Map View Placeholder (Showing {filteredRestrooms.length} results)
            </div>

            {/* Search and Filters */}
            <div className="space-y-3">
                <input
                    type="text"
                    placeholder="Search by name or address..."
                    className="w-full p-3 border border-gray-300 rounded-xl focus:ring-green-500 focus:border-green-500"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
                <div className="flex space-x-2 overflow-x-auto pb-1">
                    <FilterButton 
                        label="♿ ADA Accessible" 
                        isActive={filterAccessible} 
                        onClick={() => setFilterAccessible(!filterAccessible)} 
                        isPremium={false}
                    />
                    <FilterButton 
                        label="⭐ 4.0+ Rating" 
                        isActive={filterRating} 
                        onClick={handleRatingFilterClick}
                        isPremium={true}
                        isPremiumUser={isPremiumUser}
                    />
                    {/* Add more filters here */}
                </div>
            </div>

            {/* Restroom List */}
            <h3 className="text-xl font-semibold text-gray-700">Nearby Results ({filteredRestrooms.length})</h3>
            <div className="space-y-3">
                {filteredRestrooms.map(r => (
                    <RestroomListItem key={r.id} restroom={r} selectRestroom={selectRestroom} />
                ))}
            </div>
        </div>
    );
};

// FilterButton and RestroomListItem moved to separate component files in src/components


// --- 3.3. Details Tab ---
const DetailsTab = ({ restroom, setTab, userId }) => {
    const [rating, setRating] = useState(0);
    const [review, setReview] = useState('');
    const [message, setMessage] = useState('');
    const [showReviewModal, setShowReviewModal] = useState(false);

    if (!restroom) {
        return (
            <div className="flex flex-col items-center justify-center p-8 text-center min-h-[50vh]">
                <p className="text-xl font-semibold text-gray-600 mb-4">No restroom selected.</p>
                <button onClick={() => setTab('Maps')} className="bg-green-500 text-white py-2 px-4 rounded-xl hover:bg-green-600 transition">
                    Go to Maps to Select a Restroom
                </button>
            </div>
        );
    }

    const handleSubmitReview = async () => {
        if (rating === 0 || review.length < 10) {
            setMessage("Please provide a rating and a review of at least 10 characters.");
            return;
        }

            const newReview = {
            restroomId: restroom.id,
            rating,
            review,
            userId: userId,
            timestamp: new Date().toISOString(),
            userName: initialProfile.name, // Mock user name for display
        };

        try {
            // Saving reviews to a public collection
            const reviewsColRef = getPublicCollectionRef(db, appId, 'restroom_reviews');
            await addDoc(reviewsColRef, newReview);

            setMessage("✅ Review submitted successfully! Thanks for keeping it Kleenest.");
            setRating(0);
            setReview('');
            setShowReviewModal(false);

        } catch (error) {
            console.error("Error submitting review:", error);
            setMessage(`❌ Error: Could not submit review. ${error.message}`);
        }
    };

    return (
        <div className="space-y-6">
            <h2 className="text-3xl font-bold text-green-700">{restroom.name}</h2>
            <p className="text-gray-500">{restroom.address} • {restroom.distance}</p>

            {/* Overall Info */}
            <div className="bg-green-50 p-4 rounded-xl shadow-md border-l-4 border-green-500">
                <p className="text-2xl font-extrabold text-green-700">{restroom.rating} ⭐ Average Rating</p>
                <p className="text-sm text-gray-600 mt-1">Based on 45 reviews.</p>
            </div>

            {/* Business/Location Info */}
            <div className="bg-white p-4 rounded-xl shadow-md">
                <h3 className="text-lg font-bold text-gray-800">Business Information</h3>
                <p className="text-sm text-gray-600">Owned and maintained by Clean Spot Cafe, Est. 2018</p>
                <p className="text-sm text-gray-600">Contact: (555) 123-4567</p>
            </div>

            {/* Amenities */}
            <h3 className="text-xl font-semibold text-gray-800">Amenities</h3>
            <ul className="grid grid-cols-2 gap-2 text-sm text-gray-700 bg-white p-4 rounded-xl shadow-md">
                {restroom.amenities.map(a => <li key={a} className="flex items-center"><span className="mr-2 text-lg">✅</span> {a}</li>)}
                {restroom.accessible && <li className="flex items-center text-blue-600"><span className="mr-2 text-lg">♿</span> ADA Accessible</li>}
                {restroom.changing && <li className="flex items-center text-purple-600"><span className="mr-2 text-lg">👶</span> Baby Changing Station</li>}
            </ul>

            {/* Review Button */}
            <button
                onClick={() => setShowReviewModal(true)}
                className="w-full bg-blue-600 text-white py-3 rounded-xl hover:bg-blue-700 transition font-semibold shadow-md flex items-center justify-center"
            >
                <span className="text-xl mr-2">✍️</span> Write a Review
            </button>
            {message && <p className={`p-3 rounded-xl text-sm ${message.startsWith('✅') ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{message}</p>}

            {/* Review List Placeholder */}
            <div className="pt-4 border-t border-gray-200">
                <h3 className="text-xl font-semibold text-gray-800 mb-3">Recent Reviews</h3>
                <ReviewItem user="Mike B." rating={5} text="Immaculate! Best public restroom experience I've had. Worth the premium tag." />
                <ReviewItem user="Sarah J." rating={4} text="Very clean, but the hand dryer was a bit weak." />
            </div>

            {showReviewModal && (
                <ReviewModal 
                    restroomName={restroom.name} 
                    rating={rating} 
                    setRating={setRating} 
                    review={review} 
                    setReview={setReview} 
                    handleSubmit={handleSubmitReview} 
                    onClose={() => setShowReviewModal(false)}
                />
            )}
        </div>
    );
};

const ReviewModal = ({ restroomName, rating, setRating, review, setReview, handleSubmit, onClose }) => (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h3 className="text-2xl font-bold text-gray-800 mb-4">Review {restroomName}</h3>
            
            <div className="flex space-x-1 mb-4">
                {[1, 2, 3, 4, 5].map(star => (
                    <span
                        key={star}
                        className={`text-4xl cursor-pointer transition ${rating >= star ? 'text-yellow-400' : 'text-gray-300'}`}
                        onClick={() => setRating(star)}
                    >
                        ★
                    </span>
                ))}
            </div>
            
            <textarea
                className="w-full p-3 border border-gray-300 rounded-xl focus:ring-green-500 focus:border-green-500 mb-4"
                rows="4"
                placeholder="Share your experience (min 10 characters)..."
                value={review}
                onChange={(e) => setReview(e.target.value)}
            ></textarea>
            
            <div className="flex space-x-3">
                <button
                    onClick={onClose}
                    className="flex-1 py-3 rounded-xl bg-gray-200 text-gray-700 hover:bg-gray-300 transition font-semibold"
                >
                    Cancel
                </button>
                <button
                    onClick={handleSubmit}
                    className="flex-1 py-3 rounded-xl bg-green-600 text-white hover:bg-green-700 transition font-semibold"
                >
                    Submit Review
                </button>
            </div>
        </div>
    </div>
);

// ReviewItem moved to src/components/ReviewItem.jsx


// --- 3.4. Profile Tab ---
const ProfileTab = ({ profile, userId, isReady }) => (
    <div className="space-y-6">
        <h2 className="text-3xl font-bold text-gray-800">Your Kleenest Profile</h2>

        {/* User Info Card */}
        <div className="bg-white p-6 rounded-2xl shadow-xl flex items-center space-x-4 border-t-4 border-green-500">
            <span className="text-6xl">👤</span>
            <div>
                <p className="text-2xl font-bold text-gray-900">{profile.name}</p>
                <p className="text-lg text-gray-600 font-medium">{profile.subscriptionLevel} User</p>
                {profile.isBusinessUser && <span className="text-sm bg-blue-100 text-blue-700 px-3 py-1 rounded-full mt-1 inline-block">Business Account</span>}
            </div>
        </div>

        {/* Debug/Info for Private Data */}
        <div className="p-3 bg-gray-100 rounded-lg text-xs text-gray-600 break-all">
            <p className="font-semibold">Private Data Path Demo Info:</p>
            <p>App ID: {appId}</p>
            <p>User ID: {userId || 'N/A'}</p>
            <p>Status: {isReady ? 'Authenticated' : 'Pending'}</p>
        </div>

        {/* Stats and Gamification */}
        <h3 className="text-xl font-semibold text-gray-800">Your Achievements</h3>
        <div className="grid grid-cols-3 gap-4">
            {profile.badges.map(badge => (
                <div key={badge} className="bg-white p-4 rounded-xl shadow-md text-center">
                    <span className="text-3xl">🏆</span>
                    <p className="font-semibold text-sm mt-1">{badge}</p>
                </div>
            ))}
            <div className="bg-white p-4 rounded-xl shadow-md text-center border-2 border-dashed border-gray-300">
                <span className="text-3xl">❓</span>
                <p className="font-semibold text-sm mt-1 text-gray-500">New Badge</p>
            </div>
        </div>

        {/* Settings */}
        <h3 className="text-xl font-semibold text-gray-800">Settings & Preferences</h3>
        <div className="bg-white rounded-xl shadow-lg divide-y divide-gray-100">
            <SettingItem title="Notifications" description="Manage alerts for new reviews." />
            <SettingItem title="Subscription" description={`Manage your ${profile.subscriptionLevel} plan.`} isAction />
            <SettingItem title="Saved Locations (Premium)" description="View your list of preferred restrooms." isAction={profile.subscriptionLevel !== 'Free'} />
        </div>
    </div>
);

const SettingItem = ({ title, description, isAction = false }) => (
    <div className="flex justify-between items-center p-4">
        <div>
            <p className="font-semibold text-gray-800">{title}</p>
            <p className="text-sm text-gray-500">{description}</p>
        </div>
        {isAction ? (
            <button className="text-sm text-green-600 hover:underline">Manage</button>
        ) : (
            <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" className="sr-only peer" defaultChecked />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-green-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-600"></div>
            </label>
        )}
    </div>
);


// --- 3.5. Business Dashboard (Premium Feature) ---
const BusinessDashboard = () => (
    <div className="space-y-6">
        <h2 className="text-3xl font-bold text-blue-700">Business Dashboard</h2>
        <div className="p-4 bg-blue-50 border-l-4 border-blue-500 rounded-xl shadow-md">
            <p className="font-bold text-lg text-blue-800">Your Listing: Clean Spot Cafe</p>
            <p className="text-sm text-gray-600">Current Rating: 4.8 ⭐ (157 visits last month)</p>
        </div>

        <h3 className="text-xl font-semibold text-gray-800">Listing Management</h3>
        <div className="grid grid-cols-2 gap-4">
            <DashboardCard icon="✏️" title="Update Details" description="Change amenities and hours." />
            <DashboardCard icon="💬" title="Respond to Reviews" description="Engage with user feedback." />
        </div>

        <h3 className="text-xl font-semibold text-gray-800">Analytics & Tools</h3>
        <DashboardCard icon="📊" title="View Metrics" description="Detailed user visits and dwell time analysis." />
        
        <DashboardCard icon="🏷️" title="QR Code & Ad Management" description="Generate new QR codes and manage promotions." />
    </div>
);

const DashboardCard = ({ icon, title, description }) => (
    <div className="bg-white p-4 rounded-xl shadow-lg border border-gray-100 hover:shadow-xl transition duration-300 cursor-pointer">
        <p className="text-3xl mb-1">{icon}</p>
        <h4 className="font-bold text-lg text-gray-800">{title}</h4>
        <p className="text-sm text-gray-500">{description}</p>
    </div>
);


// --- 4. MAIN APPLICATION COMPONENT ---

const App = () => {
    // State management for Auth and Data
    const [loading, setLoading] = useState(true);
    const [isReady, setIsReady] = useState(false);
    const [userId, setUserId] = useState(null);
    const [currentUserProfile, setCurrentUserProfile] = useState(initialProfile);
    const [restrooms, setRestrooms] = useState(mockRestroomData); 
    
    // State management for UI
    const [currentTab, setCurrentTab] = useState('Home');
    const [selectedRestroom, setSelectedRestroom] = useState(null);

    // --- Firebase Initialization and Auth Logic ---
    useEffect(() => {
        const setupFirebase = async () => {
                // Prefer canvas-provided firebaseConfig if present (keeps compatibility with the environment).
                try {
                    if (firebaseConfig) {
                        const app = initializeApp(firebaseConfig);
                        db = getFirestore(app);
                        auth = getAuth(app);
                        try { setLogLevel('debug'); } catch (e) {}
                    } else {
                        // Attempt to initialize from Vite env variables
                        const initResult = initializeFirebaseFromEnv();
                        if (!initResult) {
                            console.error('Firebase config missing in globals and env. Skipping Firebase initialization.');
                            setLoading(false);
                            return;
                        }
                        db = initResult.db;
                        auth = initResult.auth;
                    }

                    let userCredential;
                    if (initialAuthToken) {
                        userCredential = await signInWithCustomToken(auth, initialAuthToken);
                    } else {
                        userCredential = await signInAnonymously(auth);
                    }

                    // Wait for auth state to be resolved
                    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
                        if (user) {
                            setUserId(user.uid);
                            setIsReady(true);
                        }
                        setLoading(false); // Stop loading once auth is resolved
                    });

                    return () => unsubscribeAuth();

                } catch (error) {
                    console.error('Error during Firebase initialization or sign-in:', error);
                    setLoading(false);
                }
            };

        setupFirebase();
    }, []);

    // --- Data Streaming (onSnapshot) Logic ---
    useEffect(() => {
        if (!isReady || !db || !userId) return;

    // 1. Listen for Private User Profile Data
    // Path: /artifacts/{appId}/users/{userId}/profiles/main
    const profileRef = getUserDocRef(db, appId, userId, 'profiles', 'main');
    const unsubscribeProfile = onSnapshot(profileRef, (docSnap) => {
            if (docSnap.exists()) {
                // Merge initial (default) profile with fetched data
                setCurrentUserProfile({ ...initialProfile, ...docSnap.data() });
                console.log("User Profile loaded/updated from Firestore.");
            } else {
                // If profile doesn't exist, create a default one
                setDoc(profileRef, initialProfile, { merge: true })
                    .then(() => console.log("Default profile created."))
                    .catch(e => console.error("Error creating profile:", e));
            }
        });

        // NOTE: For the restrooms collection, we are currently using mock data (setRestrooms(mockRestroomData))
        // To use real data, you would uncomment the following block:
        /*
        const restroomsRef = getPublicCollectionRef(db, appId, 'restrooms');
        const unsubscribeRestrooms = onSnapshot(restroomsRef, (snapshot) => {
            const fetchedRestrooms = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setRestrooms(fetchedRestrooms);
        });
        */

        return () => {
            unsubscribeProfile();
            // unsubscribeRestrooms(); // Uncomment if using real data stream
        };

    }, [isReady, userId]);

    // --- Navigation Handlers ---
    const handleSelectRestroom = useCallback((restroom) => {
        setSelectedRestroom(restroom);
        setCurrentTab('Details');
    }, []);
    
    const handleSetTab = useCallback((tab) => {
        // Only clear selected restroom if navigating away from Maps/Details
        if (tab === 'Maps' && selectedRestroom) {
            setSelectedRestroom(null);
        }
        setCurrentTab(tab);
    }, [selectedRestroom]);


    // --- Render Logic ---

    if (loading) {
        return <LoadingScreen message="Connecting to Kleenest network..." />;
    }

    if (!isReady) {
        return <LoadingScreen message="Authentication failed. Please check console for errors." bgColor="bg-red-50" textColor="text-red-700" />;
    }
    
    const isPremiumUser = currentUserProfile.subscriptionLevel !== 'Free';

    // Determine the content based on the current tab
    let TabContent;
    switch (currentTab) {
        case 'Maps':
            TabContent = <MapsTab restrooms={restrooms} selectRestroom={handleSelectRestroom} isPremiumUser={isPremiumUser} />;
            break;
        case 'Details':
            TabContent = <DetailsTab restroom={selectedRestroom || restrooms[0]} setTab={handleSetTab} userId={userId} />; 
            break;
        case 'Profile':
            TabContent = <ProfileTab profile={currentUserProfile} userId={userId} isReady={isReady} />;
            break;
        case 'Business':
            TabContent = currentUserProfile.isBusinessUser ? <BusinessDashboard /> : <HomeTab profile={currentUserProfile} />;
            break;
        case 'Home':
        default:
            TabContent = <HomeTab profile={currentUserProfile} />;
            break;
    }


    return (
        <div className="min-h-screen bg-gray-100 flex justify-center pb-24 md:pb-0 font-sans">
            <TailwindScript />
            <div className="w-full max-w-lg md:max-w-4xl bg-white shadow-2xl md:rounded-xl p-4 md:p-8">
                
                {/* Header for Desktop/Tablet */}
                <header className="hidden md:flex justify-between items-center pb-4 border-b border-gray-200 mb-6">
                    <h1 className="text-4xl font-extrabold text-green-700 tracking-tight">Kleenest</h1>
                    <nav className="flex space-x-4">
                        <DesktopNavButton id="Home" currentTab={currentTab} setTab={handleSetTab} icon="🏠" />
                        <DesktopNavButton id="Maps" currentTab={currentTab} setTab={handleSetTab} icon="🗺️" />
                        <DesktopNavButton id="Profile" currentTab={currentTab} setTab={handleSetTab} icon="👤" />
                        {currentUserProfile.isBusinessUser && <DesktopNavButton id="Business" currentTab={currentTab} setTab={handleSetTab} icon="📈" />}
                    </nav>
                </header>

                {/* Main Content Area */}
                <main className="min-h-[80vh] overflow-y-auto">
                    {TabContent}
                </main>

                {/* Bottom Navigation for Mobile */}
                <BottomNav 
                    currentTab={currentTab} 
                    setTab={handleSetTab} 
                    isBusinessUser={currentUserProfile.isBusinessUser} 
                />

                {/* Debug / Status Indicator (Hidden on Mobile) */}
                <div className="hidden md:block fixed bottom-4 right-4 bg-gray-800 text-white text-xs p-2 rounded-lg opacity-75">
                    Status: <span className="text-green-400 font-medium">Online</span> | User ID: {userId.substring(0, 8)}... | App ID: {appId.substring(0, 8)}...
                </div>

            </div>
        </div>
    );
};

export default App;