import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Pacer } from '../src/pacer.ts'

/** A reader at `pace` words/s whose words are reported `delay` ms late, in bursts. */
function read(pacer: Pacer, opts: { pace: number; delay: number; every: number; until: number; voice?: number; noise?: number }) {
  const { voice = 0.3, noise = 0.002 } = opts
  const errors: number[] = []
  for (let now = 0; now <= opts.until; now += 100) {
    // A short gap every two seconds, as between phrases.
    if (now % 200 === 0) pacer.sound(now % 2000 === 0 ? noise : voice, now)
    if (now % opts.every === 0) {
      const heard = Math.floor((Math.max(0, now - opts.delay) / 1000) * opts.pace)
      if (heard > 0) pacer.confirm(heard, now)
    }
    if (now > 3000) errors.push(pacer.tick(now) - (now / 1000) * opts.pace)
    else pacer.tick(now)
  }
  return errors
}

for (const pace of [1.8, 2.5, 3.3]) {
  test(`stays within two and a half words of a reader at ${pace} words/s`, () => {
    const errors = read(new Pacer(500), { pace, delay: 950, every: 200, until: 20000 })
    assert.ok(Math.max(...errors.map(Math.abs)) <= 2.5, `worst ${Math.max(...errors.map(Math.abs))}`)
  })
}

test('going off script moves at most four words, then returns and waits', () => {
  const p = new Pacer(500)
  p.sound(0.3, -2000)
  p.confirm(20, 0)
  let furthest = 0
  for (let now = 0; now < 10000; now += 100) {
    p.sound(0.3, now)
    furthest = Math.max(furthest, p.tick(now))
  }
  assert.ok(furthest <= 24)
  assert.equal(p.position, 20)
})

test('speaking again after a pause does not leap ahead', () => {
  const p = new Pacer(500)
  read(p, { pace: 2.5, delay: 950, every: 200, until: 6000 })
  p.sound(0.002, 6100)
  p.confirm(15, 6950)
  for (let now = 7000; now < 9000; now += 100) {
    p.sound(0.002, now)
    p.tick(now)
  }
  assert.equal(p.position, 15)
  p.sound(0.3, 9000)
  assert.equal(p.tick(9000), 15)
  p.sound(0.3, 9400)
  assert.ok(p.tick(9400) <= 16)
})

test('a revised last word does not flicker back', () => {
  const p = new Pacer(500)
  p.sound(0.3, 0)
  p.confirm(20, 0)
  const before = p.tick(100)
  p.confirm(19, 200)
  assert.ok(p.tick(250) >= before)
})

for (const [voice, noise] of [[0.05, 0.02], [0.025, 0.01], [0.03, 0.002]] as const) {
  test(`keeps up with a soft voice of ${voice} over noise of ${noise}`, () => {
    const errors = read(new Pacer(500), {
      pace: 2.5, delay: 950, every: 200, until: 20000, voice, noise,
    })
    const mean = errors.reduce((a, b) => a + b) / errors.length
    assert.ok(Math.abs(mean) < 1.2, `mean ${mean}`)
  })
}

test('a pause stops it', () => {
  const p = new Pacer(500)
  p.sound(0.3, 0)
  p.confirm(20, 0)
  p.tick(0)
  const before = p.position
  for (let now = 600; now < 5000; now += 100) {
    p.sound(0.002, now)
    p.tick(now)
  }
  assert.equal(p.position, before)
})

test('steady background noise does not count as speech', () => {
  const p = new Pacer(500)
  for (let now = 0; now < 30000; now += 250) p.sound(0.03, now)
  p.confirm(20, 30000)
  p.tick(30100)
  assert.equal(p.position, 20)
})

test('does not move before the first words, flicker back, or pass the end', () => {
  const p = new Pacer(22)
  p.sound(0.3, 0)
  assert.equal(p.tick(3000), 0)
  for (let now = 250; now <= 3250; now += 250) p.sound(0.3, now)
  p.confirm(20, 3000)
  assert.equal(p.tick(3400), 22)
  p.confirm(21, 3450)
  assert.equal(p.position, 22)
})

test('follows a jump back and a manual scroll', () => {
  const p = new Pacer(500)
  p.confirm(50, 0)
  p.confirm(30, 100)
  assert.equal(p.position, 30)
  p.seek(10)
  p.sound(0.3, 200)
  assert.equal(p.tick(300), 10)
})
