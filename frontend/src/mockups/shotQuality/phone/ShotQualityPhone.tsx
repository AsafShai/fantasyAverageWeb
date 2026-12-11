// /mockups/shot-quality/phone/:view, the phone mockups on their own page (no site nav), so the
// mockups page can show them at a real phone width in a frame. Behind VITE_FF_SHOT_QUALITY_MOCKUPS.
import { useEffect } from 'react'
import { useParams } from 'react-router'
import { ensureMobileFonts } from '../../../mobile/fonts'
import PhoneBoardPage from './PhoneBoardPage'
import PhonePlayerPage from './PhonePlayerPage'

export default function ShotQualityPhone() {
  const { view } = useParams<{ view: string }>()
  useEffect(() => ensureMobileFonts(), [])
  return view === 'board' ? <PhoneBoardPage /> : <PhonePlayerPage />
}
