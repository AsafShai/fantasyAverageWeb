import { Link } from 'react-router'
import { MINIGAMES } from '../minigames/catalog'
import { useMobileRedesign } from '../mobile/flag'
import MobileMinigames from '../mobile/minigames/MobileMinigames'
import { Heading } from '../ui'

const Minigames = () => {
  const mobile = useMobileRedesign()
  if (mobile) return <MobileMinigames games={MINIGAMES} />
  return (
    <div className="max-w-5xl mx-auto px-4 pb-12">
      <div className="mb-8">
        <Heading as="h1" size="hero" brand className="mb-2">
          Minigames
        </Heading>
        <p className="text-ink-4">
          Play NBA guessing games and climb each game&apos;s top-5 streak leaderboard
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {MINIGAMES.map((g) => (
          <Link
            key={g.slug}
            to={`/minigames/${g.slug}`}
            className="block rounded-xl border border-line bg-surface p-6 shadow-sm hover:border-focus hover:shadow-md transition-all"
          >
            <div className="text-3xl mb-3">{g.emoji}</div>
            <Heading className="font-semibold mb-1">
              {g.title}
            </Heading>
            <p className="text-sm text-ink-4">{g.description}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}

export default Minigames
