import { describe, it, expect } from 'vitest'
import { HOME_STRIP_DAYS, monthAxis, STRIP_DAYS, stripLayout } from './stripLayout'
import { activityAt, daysBefore } from '../../test/overviews'
import { SHORT_MONTH, siteDate } from '../../test/siteDates'

const NOW = new Date('2026-12-03T12:00:00Z')

describe('stripLayout', () => {
  it('places each story of the window by its date, oldest first, from 0 at the window start to 100 now', () => {
    const layout = stripLayout(activityAt(NOW, [STRIP_DAYS, STRIP_DAYS / 2, 0]), { now: NOW })
    expect(layout.dots.map(d => Math.round(d.left))).toEqual([0, 50, 100])
  })

  it('draws the earlier stub only with older stories, counting the dots a shorter window pushes out', () => {
    expect(stripLayout(activityAt(NOW, [10, 20]), { now: NOW }).earlier).toBe(0)
    expect(stripLayout(activityAt(NOW, [10, 20], { earlier: 3 }), { now: NOW }).earlier).toBe(3)
    const home = stripLayout(activityAt(NOW, [10, 100, 150], { earlier: 3 }), { now: NOW, days: HOME_STRIP_DAYS })
    expect(home.earlier).toBe(5)
    expect(home.dots).toHaveLength(1)
  })

  it('spans the track from the first story of the window to the last, and draws none without one', () => {
    const { dots, track } = stripLayout(activityAt(NOW, [120, 60, 30]), { now: NOW })
    expect(track).toEqual({ left: dots[0]!.left, width: dots[2]!.left - dots[0]!.left })
    expect(stripLayout(activityAt(NOW, [], { earlier: 2 }), { now: NOW }).track).toBeNull()
  })

  it('draws turning points larger, and this story larger still', () => {
    const activity = activityAt(NOW, [30, 20, 10], { turning: [20] })
    const { dots, markShown } = stripLayout(activity, { now: NOW, dot: 7, markDate: daysBefore(NOW, 10) })
    expect(dots.map(d => [d.size, d.turningPoint, d.mark])).toEqual([
      [7, false, false],
      [9, true, false],
      [11, false, true],
    ])
    expect(markShown).toBe(true)
  })

  it('says whether the marked story is the newest, so the strip can leave out its legend', () => {
    expect(stripLayout(activityAt(NOW, [30, 20, 10]), { now: NOW, markDate: daysBefore(NOW, 10) }).markIsLatest).toBe(true)
    const older = stripLayout(activityAt(NOW, [30, 20, 10]), { now: NOW, markDate: daysBefore(NOW, 20) })
    expect([older.markShown, older.markIsLatest]).toEqual([true, false])
    expect(stripLayout(activityAt(NOW, [10]), { now: NOW }).markIsLatest).toBe(false)
  })

  it('says when the marked story falls outside the window, or is not among the stories', () => {
    expect(stripLayout(activityAt(NOW, [10], { earlier: 1 }), { now: NOW, markDate: daysBefore(NOW, 300) }).markShown).toBe(false)
    expect(stripLayout(activityAt(NOW, [10]), { now: NOW, markDate: daysBefore(NOW, 11) }).markShown).toBe(false)
    expect(stripLayout(activityAt(NOW, [10]), { now: NOW }).markShown).toBe(false)
  })

  it('ticks each month start inside the window, and names the month the window starts in', () => {
    const layout = stripLayout(activityAt(NOW, []), { now: NOW })
    // Jun 3 to Dec 3: Jul 1 … Dec 1
    expect(layout.ticks).toHaveLength(6)
    expect(layout.ticks.every((t, i) => t > 0 && t < 100 && (i === 0 || t > layout.ticks[i - 1]!))).toBe(true)
    expect(layout.startMonth).toBe(siteDate('2026-06-01', SHORT_MONTH))
    expect(stripLayout(activityAt(NOW, []), { now: NOW, days: HOME_STRIP_DAYS }).startMonth).toBe(siteDate('2026-09-01', SHORT_MONTH))
  })
})

describe('monthAxis', () => {
  it('labels the month ticks clear of the ends, at the ticks themselves', () => {
    const axis = monthAxis(STRIP_DAYS, NOW)
    // Dec 1 is too close to "Now"
    expect(axis.map(a => a.label)).toEqual(['07', '08', '09', '10', '11'].map(month => siteDate(`2026-${month}-01`, SHORT_MONTH)))
    expect(axis.map(a => a.left)).toEqual(stripLayout(activityAt(NOW, []), { now: NOW }).ticks.slice(0, 5))
  })
})
