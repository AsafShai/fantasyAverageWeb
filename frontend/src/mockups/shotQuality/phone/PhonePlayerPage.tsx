// Phone mockup: the player page's Shooting tab in the mobile redesign (mobile/profile). It is
// the real phone tab (ShootingTabMobileContent) fed a sample response; the hero and the tab
// switch are drawn here because the page around them needs a real player.
import { useState } from 'react'
import { Card, Segmented } from '../../../mobile/ui'
import { ShootingTabMobileContent } from '../../../mobile/profile/ShootingTabMobile'
import { PLAYER_TAB_OPTIONS } from '../../../pages/playerProfileTabs'
import '../../../mobile/profile/profile.css'
import { SAMPLE_BREAKDOWN } from '../sampleBreakdown'
import { NAW } from '../sampleData'

export default function PhonePlayerPage() {
  const [baselineSeasons, setBaselineSeasons] = useState(2)
  return (
    <div className="mr-root mr-pp min-h-screen" style={{ paddingTop: 24, paddingBottom: 32 }}>
      <span className="mr-link mr-pp-back">← Back</span>
      <Card className="mr-pp-hero" aria-label="Player">
        <div className="mr-pp-photo"><span aria-hidden="true">🏀</span></div>
        <div className="mr-pp-who">
          <h1 className="mr-h1 mr-pp-name">{NAW.name}<span className="mr-pp-num"> #{NAW.jersey}</span></h1>
          <span className="mr-meta">{NAW.team} ({NAW.abbr}) · {NAW.position}</span>
          <span className="mr-pp-badge mr-pp-owner">Rostered by DORELIT</span>
        </div>
      </Card>
      <Segmented label="Player page section" options={PLAYER_TAB_OPTIONS} value="shooting" onChange={() => {}} />
      <ShootingTabMobileContent data={SAMPLE_BREAKDOWN} baselineSeasons={baselineSeasons} onBaselineChange={setBaselineSeasons} />
    </div>
  )
}
