import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getCurrentUser, logout, type CurrentUser } from './features/auth/auth'
import LoginForm from './features/auth/LoginForm'
import './App.css'
import LessonSelectionPage from './features/practice/Lessons/LessonSelectionPage'
import PracticePage from './features/practice/PracticePage'
import type { Passage } from './features/practice/passage'

const uploadsConfigured = import.meta.env.DEV || import.meta.env.VITE_ENABLE_UPLOAD === 'true'

export default function App() {
	const [selectedPassageId, setSelectedPassageId] = useState<number | null>(null)
	const [selectedDifficulty, setSelectedDifficulty] = useState<Passage['difficulty'] | null>(null)
	const [user, setUser] = useState<CurrentUser | null>()
	const [authError, setAuthError] = useState('')
	const [signingOut, setSigningOut] = useState(false)
	const lessonsScrollY = useRef(0)

	const uploadsEnabled = uploadsConfigured && !signingOut &&
		(user?.isAdmin === true || user?.isBetaTester === true)

	useEffect(() => {
		if (!uploadsConfigured) return

		let active = true
		getCurrentUser()
			.then(current => {
				if (active) setUser(current)
			})
			.catch(() => {
				if (active) setAuthError('Couldn’t check your session. Refresh to retry.')
			})

		return () => { active = false }
	}, [])

	async function signOut() {
		setSigningOut(true)
		setAuthError('')
		try {
			await logout()
			setUser(null)
		} catch {
			setAuthError('Couldn’t sign out. Please try again.')
		} finally {
			setSigningOut(false)
		}
	}

	function handleStartPractice(passageId: number) {
		lessonsScrollY.current = window.scrollY
		setSelectedPassageId(passageId)
	}

	useLayoutEffect(() => {
		window.scrollTo(0, selectedPassageId === null ? lessonsScrollY.current : 0)
	}, [selectedPassageId])

	return selectedPassageId !== null
		? (
			<PracticePage
				key={selectedPassageId}
				initialPassageId={selectedPassageId}
				uploadsEnabled={uploadsEnabled}
				onBack={() => setSelectedPassageId(null)}
			/>
		)
		: (
			<LessonSelectionPage
				selectedDifficulty={selectedDifficulty}
				onDifficultyChange={setSelectedDifficulty}
				onStartPractice={handleStartPractice}
			>
				{authError && <p role="alert">{authError}</p>}
				{user === null && (
					<details>
						<summary>Beta tester sign in</summary>
						<LoginForm onLogin={setUser} />
					</details>
				)}
				{user && (
					<div>
						<span role="status">{user.email ? `Signed in as ${user.email}` : 'Signed in'}</span>{' '}
						<button type="button" onClick={signOut} disabled={signingOut}>
							{signingOut ? 'Signing out…' : 'Sign out'}
						</button>
					</div>
				)}
			</LessonSelectionPage>
		)
}
