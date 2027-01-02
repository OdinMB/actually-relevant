import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// --- Hoisted mocks ---

const mockPrisma = vi.hoisted(() => ({
  $disconnect: vi.fn().mockResolvedValue(undefined),
}))

const mockStartScheduler = vi.hoisted(() => vi.fn())
const mockStopScheduler = vi.hoisted(() => vi.fn())
const mockWaitForRunningJobs = vi.hoisted(() => vi.fn().mockResolvedValue([]))

const mockGetProcessingStoryIds = vi.hoisted(() => vi.fn().mockReturnValue([]))
const mockTaskRegistryDestroy = vi.hoisted(() => vi.fn())

const mockServerClose = vi.hoisted(() => vi.fn((cb: () => void) => cb()))
const mockListen = vi.hoisted(() =>
  vi.fn((_port: unknown, cb: () => void) => {
    cb()
    return { close: mockServerClose }
  }),
)

const mockApp = vi.hoisted(() => ({
  listen: mockListen,
}))

// --- Module mocks ---

vi.mock('./lib/prisma.js', () => ({ default: mockPrisma }))
vi.mock('./lib/logger.js', () => ({
  createLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  }),
}))
vi.mock('./jobs/scheduler.js', () => ({
  startScheduler: mockStartScheduler,
  stopScheduler: mockStopScheduler,
  waitForRunningJobs: mockWaitForRunningJobs,
}))
vi.mock('./lib/taskRegistry.js', () => ({
  taskRegistry: {
    getProcessingStoryIds: mockGetProcessingStoryIds,
    destroy: mockTaskRegistryDestroy,
  },
}))
vi.mock('./app.js', () => ({ default: mockApp }))
const mockReleaseHeldLeases = vi.hoisted(() => vi.fn().mockResolvedValue(0))
vi.mock('./services/podcastPipeline.js', () => ({ releaseHeldLeases: mockReleaseHeldLeases }))
const mockReleaseHeldJobLeases = vi.hoisted(() => vi.fn().mockResolvedValue(0))
vi.mock('./jobs/jobLease.js', () => ({ releaseHeldJobLeases: mockReleaseHeldJobLeases }))
const mockRecordShutdownInterruptions = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('./jobs/interruptedRuns.js', () => ({ recordShutdownInterruptions: mockRecordShutdownInterruptions }))
const mockCheckPodcastConfigAtBoot = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('./jobs/podcastBootCheck.js', () => ({ checkPodcastConfigAtBoot: mockCheckPodcastConfigAtBoot }))
const mockBackfillSourceSummariesAtBoot = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('./jobs/sourceSummaryBoot.js', () => ({ backfillSourceSummariesAtBoot: mockBackfillSourceSummariesAtBoot }))
const mockInstallProcessErrorHandlers = vi.hoisted(() => vi.fn())
vi.mock('./lib/processErrors.js', () => ({ installProcessErrorHandlers: mockInstallProcessErrorHandlers }))
const mockStartHomepageRefresh = vi.hoisted(() => vi.fn())
const mockStopHomepageRefresh = vi.hoisted(() => vi.fn())
vi.mock('./services/homepage.js', () => ({ startHomepageRefresh: mockStartHomepageRefresh, stopHomepageRefresh: mockStopHomepageRefresh }))
const mockMemory = vi.hoisted(() => ({ logMemory: vi.fn(), startMemoryMonitor: vi.fn(), stopMemoryMonitor: vi.fn() }))
vi.mock('./lib/memoryMonitor.js', () => mockMemory)
const mockApiUsage = vi.hoisted(() => ({ startApiUsageWrites: vi.fn(), stopApiUsageWrites: vi.fn() }))
vi.mock('./services/apiUsage.js', () => mockApiUsage)

const { config } = await import('./config.js')

// Import after mocks are set up
const indexModule = await import('./index.js')

// Before beforeEach clears the mocks: the handlers are installed once, at import
const installedAtImport = mockInstallProcessErrorHandlers.mock.calls.length

describe('server index', () => {
  it('installs the process-level error handlers at startup', () => {
    expect(installedAtImport).toBe(1)
  })

  const mockProcessExit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never)

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    indexModule._resetShutdownState()
    mockGetProcessingStoryIds.mockReturnValue([])
    mockServerClose.mockImplementation((cb: () => void) => cb())
    mockPrisma.$disconnect.mockResolvedValue(undefined)
    mockWaitForRunningJobs.mockResolvedValue([])
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('shutdown()', () => {
    it('stops scheduler, closes server, destroys task registry, and disconnects prisma', async () => {
      const shutdownPromise = indexModule.shutdown()
      // Advance past any polling intervals
      await vi.advanceTimersByTimeAsync(1000)
      await shutdownPromise

      expect(mockStopScheduler).toHaveBeenCalledTimes(1)
      expect(mockStopHomepageRefresh).toHaveBeenCalledTimes(1)
      expect(mockMemory.stopMemoryMonitor).toHaveBeenCalledTimes(1)
      expect(mockApiUsage.stopApiUsageWrites).toHaveBeenCalledTimes(1)
      expect(mockServerClose).toHaveBeenCalledTimes(1)
      expect(mockTaskRegistryDestroy).toHaveBeenCalledTimes(1)
      expect(mockPrisma.$disconnect).toHaveBeenCalledTimes(1)
    })

    it('calls shutdown steps in correct order: scheduler, server, drain, prisma', async () => {
      const callOrder: string[] = []
      mockStopScheduler.mockImplementation(() => {
        callOrder.push('stopScheduler')
      })
      mockServerClose.mockImplementation((cb: () => void) => {
        callOrder.push('serverClose')
        cb()
      })
      mockWaitForRunningJobs.mockImplementation(async () => {
        callOrder.push('waitForJobs')
        return []
      })
      mockTaskRegistryDestroy.mockImplementation(() => {
        callOrder.push('taskRegistryDestroy')
      })
      mockReleaseHeldLeases.mockImplementation(async () => {
        callOrder.push('releasePodcastLeases')
        return 0
      })
      mockReleaseHeldJobLeases.mockImplementation(async () => {
        callOrder.push('releaseJobLeases')
        return 0
      })
      mockPrisma.$disconnect.mockImplementation(async () => {
        callOrder.push('prismaDisconnect')
      })

      const shutdownPromise = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(1000)
      await shutdownPromise

      expect(callOrder).toEqual([
        'stopScheduler',
        'serverClose',
        'waitForJobs',
        'taskRegistryDestroy',
        'releasePodcastLeases',
        'releaseJobLeases',
        'prismaDisconnect',
      ])
    })

    it('still disconnects when releasing the podcast leases fails', async () => {
      mockReleaseHeldLeases.mockRejectedValueOnce(new Error('db gone'))
      const shutdownPromise = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(1000)
      await shutdownPromise
      expect(mockPrisma.$disconnect).toHaveBeenCalledTimes(1)
    })

    it('still releases job leases and disconnects when releasing the podcast leases fails', async () => {
      mockReleaseHeldLeases.mockRejectedValueOnce(new Error('db gone'))
      mockReleaseHeldJobLeases.mockRejectedValueOnce(new Error('db gone'))
      const shutdownPromise = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(1000)
      await shutdownPromise
      expect(mockReleaseHeldJobLeases).toHaveBeenCalledTimes(1)
      expect(mockPrisma.$disconnect).toHaveBeenCalledTimes(1)
    })

    it('prevents double-shutdown (second call is a no-op)', async () => {
      // First shutdown
      const first = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(1000)
      await first

      // Second shutdown should be a no-op
      const second = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(1000)
      await second

      expect(mockStopScheduler).toHaveBeenCalledTimes(1)
      expect(mockServerClose).toHaveBeenCalledTimes(1)
      expect(mockPrisma.$disconnect).toHaveBeenCalledTimes(1)
    })

    it('sets a force-exit timeout with .unref()', async () => {
      const mockUnref = vi.fn()
      const originalSetTimeout = globalThis.setTimeout
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: TimerHandler, ms?: number) => {
        const timer = originalSetTimeout(fn as (...args: unknown[]) => void, ms)
        ;(timer as unknown as { unref: typeof mockUnref }).unref = mockUnref
        return timer
      }) as unknown as typeof setTimeout)

      const shutdownPromise = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(1000)
      await shutdownPromise

      // Find the call that sets the 10-second force-exit timeout
      const forceExitCall = setTimeoutSpy.mock.calls.find(([, ms]) => ms === 10_000)
      expect(forceExitCall).toBeDefined()
      expect(mockUnref).toHaveBeenCalled()

      setTimeoutSpy.mockRestore()
    })

    it('waits for running tasks to drain before disconnecting prisma', async () => {
      // First call returns running tasks, second call returns empty
      mockGetProcessingStoryIds.mockReturnValueOnce(['story-1', 'story-2']).mockReturnValueOnce(['story-1']).mockReturnValueOnce([])

      const callOrder: string[] = []
      mockPrisma.$disconnect.mockImplementation(async () => {
        callOrder.push('prismaDisconnect')
      })
      mockTaskRegistryDestroy.mockImplementation(() => {
        callOrder.push('taskRegistryDestroy')
      })

      const shutdownPromise = indexModule.shutdown()

      // Advance through polling intervals (500ms each)
      await vi.advanceTimersByTimeAsync(500)
      await vi.advanceTimersByTimeAsync(500)
      await vi.advanceTimersByTimeAsync(500)
      await shutdownPromise

      // Should have polled multiple times
      expect(mockGetProcessingStoryIds).toHaveBeenCalledTimes(3)
      // Prisma should disconnect after tasks drained
      expect(callOrder).toEqual(['taskRegistryDestroy', 'prismaDisconnect'])
    })

    it('breaks out of drain loop when deadline exceeded and still runs cleanup', async () => {
      // Always return running tasks (never drains)
      mockGetProcessingStoryIds.mockReturnValue(['stuck-task'])

      const shutdownPromise = indexModule.shutdown()

      // Advance past the drain deadline (FORCE_EXIT_MS - 1000 = 9000ms)
      await vi.advanceTimersByTimeAsync(10_000)
      await shutdownPromise

      // Should still clean up even though tasks never drained
      expect(mockTaskRegistryDestroy).toHaveBeenCalledTimes(1)
      expect(mockPrisma.$disconnect).toHaveBeenCalledTimes(1)
      expect(mockProcessExit).toHaveBeenCalledWith(0)
    })

    it('waits for running jobs within the drain deadline before releasing job leases', async () => {
      let finishJob!: () => void
      mockWaitForRunningJobs.mockImplementation(
        () =>
          new Promise<string[]>(r => {
            finishJob = () => r([])
          }),
      )

      const shutdownPromise = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(2000)
      expect(mockWaitForRunningJobs).toHaveBeenCalledTimes(1)
      const timeoutMs = mockWaitForRunningJobs.mock.calls[0][0]
      expect(timeoutMs).toBeGreaterThan(0)
      expect(timeoutMs).toBeLessThanOrEqual(9000)
      expect(mockReleaseHeldJobLeases).not.toHaveBeenCalled()

      finishJob()
      await shutdownPromise
      expect(mockReleaseHeldJobLeases).toHaveBeenCalledTimes(1)
      expect(mockProcessExit).toHaveBeenCalledWith(0)
    })

    it('carries on with cleanup when a job is still running at the deadline', async () => {
      mockWaitForRunningJobs.mockResolvedValue(['crawl_feeds'])
      const shutdownPromise = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(1000)
      await shutdownPromise
      expect(mockReleaseHeldJobLeases).toHaveBeenCalledTimes(1)
      expect(mockPrisma.$disconnect).toHaveBeenCalledTimes(1)
    })

    it('records the jobs still running at the deadline as interrupted, before releasing the job leases', async () => {
      mockWaitForRunningJobs.mockResolvedValue(['crawl_feeds'])
      const shutdownPromise = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(1000)
      await shutdownPromise

      expect(mockRecordShutdownInterruptions).toHaveBeenCalledWith(['crawl_feeds'])
      expect(mockRecordShutdownInterruptions.mock.invocationCallOrder[0]).toBeLessThan(mockReleaseHeldJobLeases.mock.invocationCallOrder[0]!)
    })

    it('records no interruption when every job finished within the deadline', async () => {
      const shutdownPromise = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(1000)
      await shutdownPromise
      expect(mockRecordShutdownInterruptions).not.toHaveBeenCalled()
    })

    it('calls process.exit(0) on successful shutdown', async () => {
      const shutdownPromise = indexModule.shutdown()
      await vi.advanceTimersByTimeAsync(1000)
      await shutdownPromise

      expect(mockProcessExit).toHaveBeenCalledWith(0)
    })
  })

  describe('startBackgroundWork()', () => {
    afterEach(() => {
      config.scheduler.enabled = true
    })

    it('starts the scheduler and checks the podcast configuration', () => {
      config.scheduler.enabled = true
      indexModule.startBackgroundWork()
      expect(mockStartScheduler).toHaveBeenCalledTimes(1)
      expect(mockCheckPodcastConfigAtBoot).toHaveBeenCalledTimes(1)
    })

    it('skips the podcast configuration check where the scheduler is disabled', () => {
      config.scheduler.enabled = false
      indexModule.startBackgroundWork()
      expect(mockCheckPodcastConfigAtBoot).not.toHaveBeenCalled()
    })

    it('backfills owed source summaries in the process that schedules jobs, and only there', () => {
      config.scheduler.enabled = true
      indexModule.startBackgroundWork()
      expect(mockBackfillSourceSummariesAtBoot).toHaveBeenCalledTimes(1)
      mockBackfillSourceSummariesAtBoot.mockClear()
      config.scheduler.enabled = false
      indexModule.startBackgroundWork()
      expect(mockBackfillSourceSummariesAtBoot).not.toHaveBeenCalled()
    })

    it('warms the homepage data whether or not this process schedules jobs', () => {
      for (const enabled of [true, false]) {
        config.scheduler.enabled = enabled
        mockStartHomepageRefresh.mockClear()
        indexModule.startBackgroundWork()
        expect(mockStartHomepageRefresh).toHaveBeenCalledTimes(1)
      }
    })

    it('logs memory at once and starts the periodic memory line', () => {
      mockMemory.logMemory.mockClear()
      mockMemory.startMemoryMonitor.mockClear()
      indexModule.startBackgroundWork()
      expect(mockMemory.logMemory).toHaveBeenCalledTimes(1)
      expect(mockMemory.startMemoryMonitor).toHaveBeenCalledTimes(1)
    })
  })

  describe('exports', () => {
    it('exports the app as default', () => {
      expect(indexModule.default).toBe(mockApp)
    })

    it('exports shutdown as a named export', () => {
      expect(typeof indexModule.shutdown).toBe('function')
    })
  })
})
