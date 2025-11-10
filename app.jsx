// COMPLETE App.jsx - Copy this ENTIRE file
// Replace your existing App.jsx with this

import React, { useState, useEffect, useCallback } from 'react';
import { initializeApp, setLogLevel } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, doc, setDoc, onSnapshot, query, addDoc, orderBy, limit } from 'firebase/firestore';
import initializeFirebaseFromEnv, { getUserDocRef, getPublicCollectionRef } from './src/firebase.js';

// Utilities
import { getUserLocation, sortByDistance, formatDistance } from './src/utils/geoUtils.js';
import { 
  handleFirebaseError, 
  handleAuthError, 
  validateReview, 
  logError,
  getUserFriendlyMessage 
} from './src/utils/errorHandler.js';

// Components
import StatCard from './src/components/StatCard.jsx';
import FilterButton from './src/components/FilterButton.jsx';
import RestroomListItem from './src/components/RestroomListItem.jsx';
import ReviewItem from './src/components/ReviewItem.jsx';
import PremiumUpgradeModal from './src/components/PremiumUpgradeModal.jsx';

const TailwindScript = () => <script src="https://cdn.tailwindcss.com"></script>;

const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : null;
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

let db = null;
let auth = null;

const initialProfile = {
    name: 'Traveler Joe',
    isBusinessUser: false,
    points: 150,
    badges: ['First Check-in', '5-Star Reviewer'],
    subscriptionLevel: 'Free',
    preferredLocations: [],
    email: '',
};

// Layout Components
const BottomNav = ({ currentTab, setTab, isBusinessUser }) => {
    const tabs = [
        { id: 'Home', icon: '🏠' },
        { id: 'Maps', icon: '🗺️' },
        { id: 'Details', icon: '🧼' },
        { id: 'Profile', icon: '👤' },
    ];
    if (isBusinessUser) tabs.push({ id: 'Business', icon: '📈' });

    return (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 shadow-2xl flex justify-around p-2 z-50 md:hidden">
            {tabs.map(tab => (
                <button
                    key={tab.id}
                    onClick={() => setTab(tab.id)}
                    className={`flex flex-col items-center p-2 rounded-xl transition duration-200 ${
                        currentTab === tab.id ? 'text-green-600 bg-green-50' : 'text-gray-500 hover:text-green-500 hover:bg-gray-100'
                    }`}
                >
                    <span className="text-xl">{tab.icon}</span>
                    <span className="text-xs mt-1 font-medium">{tab.id}</span>
                </button>
            ))}
        </div>
    );
};

const DesktopNavButton = ({ id, currentTab, setTab, icon }) => (
    <button
        onClick={() => setTab(id)}
        className={`flex items-center space-x-2 py-2 px-4 rounded-xl transition duration-200 text-lg font-medium ${
            currentTab === id ? 'text-white bg-green-600 shadow-lg' : 'text-gray-600 hover:text-green-600 hover:bg-gray-100'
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

const ErrorDisplay = ({ error, onRetry }) => (
    <div className="flex flex-col items-center justify-center min-h-screen bg-red-50 p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md text-center">
            <span className="text-6xl mb-4 block">⚠️</span>
            <h2 className="text-2xl font-bold text-gray-800 mb-2">Oops!</h2>
            <p className="text-gray-600 mb-6">{getUserFriendlyMessage(error)}</p>
            {onRetry && (
                <button onClick={onRetry} className="bg-green-600 text-white py-3 px-6 rounded-xl hover:bg-green-700 transition font-semibold">
                    Try Again
                </button>
            )}
        </div>
    </div>
);

// Tab Components
const HomeTab = ({ profile }) => (
    <div className="space-y-6">
        <h2 className="text-4xl font-extrabold text-green-700">Welcome back, {profile.name}!</h2>
        <div className="grid grid-cols-2 gap-4">
            <StatCard icon="⭐" label="Your Rating" value="4.7" />
            <StatCard icon="🏅" label="Your Points" value={profile.points} />
            <StatCard icon="✨" label="Cleanest Visited" value="12" />
            <StatCard icon="🎯" label="Next Badge" value="Reviewer Pro" />
        </div>
        <div className="p-4 rounded-xl shadow-md bg-blue-50 border-l-4 border-green-500">
            <h4 className="font-bold text-lg text-gray-800">Featured Promotion</h4>
            <p className="text-sm text-gray-600">Get 10% off at Clean Spot Cafe when you check in!</p>
        </div>
        <h3 className="text-xl font-semibold text-gray-700 pt-4">Community Activity</h3>
        <div className="flex items-start space-x-3 p-3 bg-white rounded-lg shadow-sm">
            <span className="text-xl">💬</span>
            <p className="text-sm text-gray-700"><span className="font-semibold text-green-600">JaneD</span> left a 5-star review at Transit Hub</p>
        </div>
        <div className="flex items-start space-x-3 p-3 bg-white rounded-lg shadow-sm">
            <span className="text-xl">💬</span>
            <p className="text-sm text-gray-700"><span className="font-semibold text-green-600">MikeB</span> earned the 'Eco Warrior' badge!</p>
        </div>
    </div>
);

const MapsTab = ({ restrooms, selectRestroom, isPremiumUser, showUpgradeModal, userLocation, requestLocation, locationError }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [filterAccessible, setFilterAccessible] = useState(false);
    const [filterRating, setFilterRating] = useState(false);
    const [filterChanging, setFilterChanging] = useState(false);

    const filteredRestrooms = restrooms
        .filter(r => 
            (r.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
             r.address.toLowerCase().includes(searchTerm.toLowerCase())) &&
            (!filterAccessible || r.accessible) &&
            (!filterRating || r.rating >= 4.0) &&
            (!filterChanging || r.changing)
        )
        .sort((a, b) => (filterRating ? b.rating - a.rating : 0));

    const handlePremiumFilter = (filterName, currentState, setState) => {
        if (!isPremiumUser && !currentState) {
            showUpgradeModal(filterName);
            return;
        }
        setState(!currentState);
    };

    return (
        <div className="space-y-4">
            <div className="flex justify-between items-center">
                <h2 className="text-3xl font-bold text-gray-800">Find the Kleenest Spot</h2>
                {!userLocation && (
                    <button onClick={requestLocation} className="bg-green-600 text-white px-4 py-2 rounded-xl hover:bg-green-700 transition text-sm font-semibold flex items-center">
                        <span className="mr-2">📍</span>Enable Location
                    </button>
                )}
            </div>
            {locationError && (
                <div className="bg-yellow-50 border-l-4 border-yellow-500 p-3 rounded">
                    <p className="text-sm text-yellow-800">{locationError}</p>
                </div>
            )}
            {userLocation && (
                <div className="bg-green-50 border-l-4 border-green-500 p-3 rounded">
                    <p className="text-sm text-green-800">📍 Showing results near you</p>
                </div>
            )}
            <div className="bg-gray-200 h-64 rounded-xl shadow-inner flex items-center justify-center text-gray-600 font-semibold mb-4 border-4 border-gray-300">
                🗺️ Interactive Map View ({filteredRestrooms.length} results)
            </div>
            <div className="space-y-3">
                <input
                    type="text"
                    placeholder="Search by name or address..."
                    className="w-full p-3 border border-gray-300 rounded-xl focus:ring-green-500 focus:border-green-500"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
                <div className="flex space-x-2 overflow-x-auto pb-1">
                    <FilterButton label="♿ ADA Accessible" isActive={filterAccessible} onClick={() => setFilterAccessible(!filterAccessible)} isPremium={false} />
                    <FilterButton label="⭐ 4.0+ Rating" isActive={filterRating} onClick={() => handlePremiumFilter('4.0+ Rating Filter', filterRating, setFilterRating)} isPremium={true} isPremiumUser={isPremiumUser} />
                    <FilterButton label="👶 Baby Changing" isActive={filterChanging} onClick={() => handlePremiumFilter('Baby Changing Filter', filterChanging, setFilterChanging)} isPremium={true} isPremiumUser={isPremiumUser} />
                </div>
            </div>
            <h3 className="text-xl font-semibold text-gray-700">{userLocation ? 'Nearby Results' : 'All Results'} ({filteredRestrooms.length})</h3>
            <div className="space-y-3">
                {filteredRestrooms.length > 0 ? (
                    filteredRestrooms.map(r => <RestroomListItem key={r.id} restroom={r} selectRestroom={selectRestroom} />)
                ) : (
                    <div className="text-center py-8 text-gray-500">
                        <p className="text-xl mb-2">🔍</p>
                        <p>No restrooms found matching your criteria</p>
                    </div>
                )}
            </div>
        </div>
    );
};

const DetailsTab = ({ restroom, setTab, userId, profile, restroomReviews }) => {
    const [rating, setRating] = useState(0);
    const [review, setReview] = useState('');
    const [message, setMessage] = useState('');
    const [showReviewModal, setShowReviewModal] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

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
        setIsSubmitting(true);
        setMessage('');
        try {
            validateReview(rating, review);
            const newReview = {
                restroomId: restroom.id,
                rating,
                review: review.trim(),
                userId,
                userName: profile.name,
                timestamp: new Date().toISOString(),
                helpful: 0,
                reported: false
            };
            const reviewsColRef = getPublicCollectionRef(db, appId, 'restroom_reviews');
            await addDoc(reviewsColRef, newReview);
            setMessage("✅ Review submitted successfully!");
            setRating(0);
            setReview('');
            setTimeout(() => setShowReviewModal(false), 1500);
        } catch (error) {
            setMessage(`❌ ${getUserFriendlyMessage(error)}`);
            logError(error, { context: 'submit_review', restroomId: restroom.id });
        } finally {
            setIsSubmitting(false);
        }
    };

    const thisRestroomReviews = restroomReviews.filter(r => r.restroomId === restroom.id);

    return (
        <div className="space-y-6">
            <button onClick={() => setTab('Maps')} className="text-green-600 hover:text-green-700 flex items-center text-sm font-medium">
                ← Back to Results
            </button>
            <h2 className="text-3xl font-bold text-green-700">{restroom.name}</h2>
            <p className="text-gray-500">{restroom.address} • {restroom.distanceFormatted || 'Distance N/A'}</p>
            <div className="bg-green-50 p-4 rounded-xl shadow-md border-l-4 border-green-500">
                <p className="text-2xl font-extrabold text-green-700">{restroom.rating} ⭐ Average Rating</p>
                <p className="text-sm text-gray-600 mt-1">Based on {restroom.totalReviews || 0} reviews.</p>
            </div>
            <h3 className="text-xl font-semibold text-gray-800">Amenities & Features</h3>
            <ul className="grid grid-cols-2 gap-2 text-sm text-gray-700 bg-white p-4 rounded-xl shadow-md">
                {restroom.amenities?.map(a => <li key={a} className="flex items-center"><span className="mr-2 text-lg">✅</span> {a}</li>)}
                {restroom.accessible && <li className="flex items-center text-blue-600"><span className="mr-2 text-lg">♿</span> ADA Accessible</li>}
                {restroom.changing && <li className="flex items-center text-purple-600"><span className="mr-2 text-lg">👶</span> Baby Changing</li>}
            </ul>
            <button onClick={() => setShowReviewModal(true)} className="w-full bg-blue-600 text-white py-3 rounded-xl hover:bg-blue-700 transition font-semibold shadow-md flex items-center justify-center">
                <span className="text-xl mr-2">✏️</span> Write a Review
            </button>
            {message && <p className={`p-3 rounded-xl text-sm ${message.startsWith('✅') ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{message}</p>}
            <div className="pt-4 border-t border-gray-200">
                <h3 className="text-xl font-semibold text-gray-800 mb-3">Recent Reviews ({thisRestroomReviews.length})</h3>
                {thisRestroomReviews.length > 0 ? thisRestroomReviews.map((r, idx) => (
                    <ReviewItem key={idx} user={r.userName} rating={r.rating} text={r.review} timestamp={r.timestamp} />
                )) : <p className="text-gray-500 text-center py-4">No reviews yet. Be the first!</p>}
            </div>
            {showReviewModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
                        <h3 className="text-2xl font-bold text-gray-800 mb-4">Review {restroom.name}</h3>
                        <div className="flex space-x-1 mb-4">
                            {[1, 2, 3, 4, 5].map(star => (
                                <span key={star} className={`text-4xl cursor-pointer transition ${rating >= star ? 'text-yellow-400' : 'text-gray-300'}`} onClick={() => !isSubmitting && setRating(star)}>★</span>
                            ))}
                        </div>
                        <textarea className="w-full p-3 border border-gray-300 rounded-xl focus:ring-green-500 focus:border-green-500 mb-4" rows="4" placeholder="Share your experience..." value={review} onChange={(e) => setReview(e.target.value)} disabled={isSubmitting}></textarea>
                        <div className="flex space-x-3">
                            <button onClick={() => setShowReviewModal(false)} disabled={isSubmitting} className="flex-1 py-3 rounded-xl bg-gray-200 text-gray-700 hover:bg-gray-300 transition font-semibold disabled:opacity-50">Cancel</button>
                            <button onClick={handleSubmitReview} disabled={isSubmitting} className="flex-1 py-3 rounded-xl bg-green-600 text-white hover:bg-green-700 transition font-semibold disabled:opacity-50">
                                {isSubmitting ? 'Submitting...' : 'Submit'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

const ProfileTab = ({ profile, showUpgradeModal }) => (
    <div className="space-y-6">
        <h2 className="text-3xl font-bold text-gray-800">Your Kleenest Profile</h2>
        <div className="bg-white p-6 rounded-2xl shadow-xl flex items-center space-x-4 border-t-4 border-green-500">
            <span className="text-6xl">👤</span>
            <div className="flex-1">
                <p className="text-2xl font-bold text-gray-900">{profile.name}</p>
                <p className="text-lg text-gray-600 font-medium">{profile.subscriptionLevel} User</p>
            </div>
            {profile.subscriptionLevel === 'Free' && (
                <button onClick={() => showUpgradeModal()} className="bg-gradient-to-r from-green-500 to-green-600 text-white px-4 py-2 rounded-xl hover:from-green-600 hover:to-green-700 transition font-semibold text-sm">
                    Upgrade
                </button>
            )}
        </div>
        <h3 className="text-xl font-semibold text-gray-800">Your Achievements</h3>
        <div className="grid grid-cols-3 gap-4">
            {profile.badges.map(badge => (
                <div key={badge} className="bg-white p-4 rounded-xl shadow-md text-center">
                    <span className="text-3xl">🏆</span>
                    <p className="font-semibold text-sm mt-1">{badge}</p>
                </div>
            ))}
        </div>
    </div>
);

const BusinessDashboard = () => (
    <div className="space-y-6">
        <h2 className="text-3xl font-bold text-blue-700">Business Dashboard</h2>
        <div className="p-4 bg-blue-50 border-l-4 border-blue-500 rounded-xl shadow-md">
            <p className="font-bold text-lg text-blue-800">Your Listing: Clean Spot Cafe</p>
            <p className="text-sm text-gray-600">Current Rating: 4.8 ⭐</p>
        </div>
    </div>
);

// Main App Component
const App = () => {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [isReady, setIsReady] = useState(false);
    const [userId, setUserId] = useState(null);
    const [currentUserProfile, setCurrentUserProfile] = useState(initialProfile);
    const [restrooms, setRestrooms] = useState([]); 
    const [restroomReviews, setRestroomReviews] = useState([]);
    const [userLocation, setUserLocation] = useState(null);
    const [locationError, setLocationError] = useState(null);
    const [currentTab, setCurrentTab] = useState('Home');
    const [selectedRestroom, setSelectedRestroom] = useState(null);
    const [showPremiumModal, setShowPremiumModal] = useState(false);
    const [premiumFeatureName, setPremiumFeatureName] = useState('');

    useEffect(() => {
        const setupFirebase = async () => {
            try {
                if (firebaseConfig) {
                    const app = initializeApp(firebaseConfig);
                    db = getFirestore(app);
                    auth = getAuth(app);
                    try { setLogLevel('debug'); } catch (e) {}
                } else {
                    const initResult = initializeFirebaseFromEnv();
                    if (!initResult) throw new Error('Firebase config missing');
                    db = initResult.db;
                    auth = initResult.auth;
                }
                if (initialAuthToken) {
                    await signInWithCustomToken(auth, initialAuthToken);
                } else {
                    await signInAnonymously(auth);
                }
                onAuthStateChanged(auth, (user) => {
                    if (user) {
                        setUserId(user.uid);
                        setIsReady(true);
                    } else {
                        setError(new Error('Authentication failed'));
                    }
                    setLoading(false);
                });
            } catch (err) {
                setError(handleAuthError(err));
                setLoading(false);
            }
        };
        setupFirebase();
    }, []);

    useEffect(() => {
        if (!isReady || !db || !userId) return;
        const unsubscribers = [];
        try {
            const profileRef = getUserDocRef(db, appId, userId, 'profiles', 'main');
            unsubscribers.push(onSnapshot(profileRef, (docSnap) => {
                if (docSnap.exists()) {
                    setCurrentUserProfile({ ...initialProfile, ...docSnap.data() });
                } else {
                    setDoc(profileRef, initialProfile, { merge: true });
                }
            }));
            const restroomsCol = collection(db, `artifacts/${appId}/public/restrooms`);
            unsubscribers.push(onSnapshot(restroomsCol, (snapshot) => {
                setRestrooms(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
            }));
            const reviewsCol = collection(db, `artifacts/${appId}/public/restroom_reviews`);
            unsubscribers.push(onSnapshot(query(reviewsCol, orderBy('timestamp', 'desc'), limit(100)), (snapshot) => {
                setRestroomReviews(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
            }));
        } catch (err) {
            logError(err, { context: 'setup_listeners' });
        }
        return () => unsubscribers.forEach(unsub => unsub());
    }, [isReady, userId]);

    const requestUserLocation = useCallback(async () => {
        setLocationError(null);
        try {
            const location = await getUserLocation();
            setUserLocation(location);
            if (restrooms.length > 0) {
                setRestrooms(sortByDistance(restrooms, location.latitude, location.longitude));
            }
        } catch (err) {
            setLocationError(err.message);
        }
    }, [restrooms]);

    useEffect(() => {
        if (isReady && restrooms.length > 0 && !userLocation && !locationError) {
            requestUserLocation();
        }
    }, [isReady, restrooms, userLocation, locationError, requestUserLocation]);

    const handleSelectRestroom = useCallback((restroom) => {
        setSelectedRestroom(restroom);
        setCurrentTab('Details');
    }, []);

    const handleShowUpgradeModal = useCallback((featureName = '') => {
        setPremiumFeatureName(featureName);
        setShowPremiumModal(true);
    }, []);

    const handleUpgrade = useCallback((plan) => {
        alert(`Payment integration coming soon! Selected: ${plan}`);
        setShowPremiumModal(false);
    }, []);

    if (loading) return <LoadingScreen message="Connecting to Kleenest..." />;
    if (error) return <ErrorDisplay error={error} onRetry={() => window.location.reload()} />;
    if (!isReady) return <LoadingScreen message="Setting up account..." />;

    const isPremiumUser = currentUserProfile.subscriptionLevel !== 'Free';
    let TabContent;
    switch (currentTab) {
        case 'Maps':
            TabContent = <MapsTab restrooms={restrooms} selectRestroom={handleSelectRestroom} isPremiumUser={isPremiumUser} showUpgradeModal={handleShowUpgradeModal} userLocation={userLocation} requestLocation={requestUserLocation} locationError={locationError} />;
            break;
        case 'Details':
            TabContent = <DetailsTab restroom={selectedRestroom} setTab={setCurrentTab} userId={userId} profile={currentUserProfile} restroomReviews={restroomReviews} />;
            break;
        case 'Profile':
            TabContent = <ProfileTab profile={currentUserProfile} showUpgradeModal={handleShowUpgradeModal} />;
            break;
        case 'Business':
            TabContent = currentUserProfile.isBusinessUser ? <BusinessDashboard /> : <HomeTab profile={currentUserProfile} />;
            break;
        default:
            TabContent = <HomeTab profile={currentUserProfile} />;
    }

    return (
        <div className="min-h-screen bg-gray-100 flex justify-center pb-24 md:pb-0 font-sans">
            <TailwindScript />
            <div className="w-full max-w-lg md:max-w-4xl bg-white shadow-2xl md:rounded-xl p-4 md:p-8">
                <header className="hidden md:flex justify-between items-center pb-4 border-b border-gray-200 mb-6">
                    <h1 className="text-4xl font-extrabold text-green-700">Kleenest</h1>
                    <nav className="flex space-x-4">
                        <DesktopNavButton id="Home" currentTab={currentTab} setTab={setCurrentTab} icon="🏠" />
                        <DesktopNavButton id="Maps" currentTab={currentTab} setTab={setCurrentTab} icon="🗺️" />
                        <DesktopNavButton id="Profile" currentTab={currentTab} setTab={setCurrentTab} icon="👤" />
                    </nav>
                </header>
                <main className="min-h-[80vh] overflow-y-auto">{TabContent}</main>
                <BottomNav currentTab={currentTab} setTab={setCurrentTab} isBusinessUser={currentUserProfile.isBusinessUser} />
                <PremiumUpgradeModal isOpen={showPremiumModal} onClose={() => setShowPremiumModal(false)} onUpgrade={handleUpgrade} featureName={premiumFeatureName} />
            </div>
        </div>
    );
};

export default App;
