import { supabase } from './supabase'

export interface InAppNotification {
  id: string
  title: string
  body: string
  is_read: boolean
}

export async function loadNotifications(): Promise<InAppNotification[]> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase
    .from('notifications')
    .select('id,title,body,is_read')
    .order('created_at', { ascending: false })
    .limit(20)

  if (error) throw new Error(error.message)
  return data ?? []
}

export async function markAllNotificationsRead(): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('is_read', false)

  if (error) throw new Error(error.message)
}
