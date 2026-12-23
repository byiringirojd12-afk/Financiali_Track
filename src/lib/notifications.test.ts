import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadNotifications, markAllNotificationsRead } from './notifications'

const query = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  order: vi.fn(),
  limit: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
}))

vi.mock('./supabase', () => ({
  supabase: { from: query.from },
}))

describe('in-app notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    query.from.mockReturnValue({ select: query.select, update: query.update })
    query.select.mockReturnValue({ order: query.order })
    query.order.mockReturnValue({ limit: query.limit })
    query.update.mockReturnValue({ eq: query.eq })
  })

  it('loads the newest notifications for the current authenticated client', async () => {
    const notifications = [{ id: 'notice-1', title: 'Bill due', body: 'Due soon', is_read: false }]
    query.limit.mockResolvedValue({ data: notifications, error: null })

    await expect(loadNotifications()).resolves.toEqual(notifications)
    expect(query.from).toHaveBeenCalledWith('notifications')
    expect(query.order).toHaveBeenCalledWith('created_at', { ascending: false })
    expect(query.limit).toHaveBeenCalledWith(20)
  })

  it('surfaces notification load errors', async () => {
    query.limit.mockResolvedValue({ data: null, error: { message: 'read denied' } })

    await expect(loadNotifications()).rejects.toThrow('read denied')
  })

  it('marks unread notifications read', async () => {
    query.eq.mockResolvedValue({ error: null })

    await expect(markAllNotificationsRead()).resolves.toBeUndefined()
    expect(query.from).toHaveBeenCalledWith('notifications')
    expect(query.update).toHaveBeenCalledWith({ is_read: true })
    expect(query.eq).toHaveBeenCalledWith('is_read', false)
  })

  it('surfaces mark-read errors rather than reporting success', async () => {
    query.eq.mockResolvedValue({ error: { message: 'update denied' } })

    await expect(markAllNotificationsRead()).rejects.toThrow('update denied')
    expect(query.eq).toHaveBeenCalledWith('is_read', false)
  })
})
