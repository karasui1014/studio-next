import { Outlet, useLocation } from 'react-router-dom'
import { Suspense, useEffect } from 'react'

import { usePremiumBootstrap } from '@/core/entitlement/api'
import { repairSongs } from '@/core/storage/songs'

import { EasterEggCredit } from './EasterEggCredit'
import { ErrorBoundary } from './ErrorBoundary'
import { SaveFailedNotice } from './SaveFailedNotice'
import { Sidebar } from './Sidebar'
import { TabBar } from './TabBar'
import { Topbar } from './Topbar'
import { DevRoleSwitcher } from './DevRoleSwitcher'

export function AppShell() {
  const { pathname } = useLocation()

  // 起動時に一度だけ、APIへ権限と限定コンテンツを聞きに行く。
  // 権限が無ければ本文は返ってこない——それが正しい姿なので、失敗扱いにしない。
  usePremiumBootstrap()

  // 以前の版で読み込んだ、日付の無い曲を直しておく
  useEffect(() => repairSongs(), [])

  // 画面を移動したら先頭に戻す
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <DevRoleSwitcher />
        <main className="mx-auto w-full max-w-[1420px] flex-1 px-4 pb-24 pt-4 lg:px-7 lg:pb-16">
          {/*
            1つの画面が壊れても、メニューは残して別の画面へ行けるようにする。
            制作ツールは開いたときに読み込む（ホームの表示を軽く保つため）。
          */}
          <ErrorBoundary resetKey={pathname}>
            <Suspense
              fallback={<p className="p-8 text-center text-sm text-muted-foreground">読み込んでいます…</p>}
            >
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <TabBar />
      <SaveFailedNotice />
      <EasterEggCredit />
    </div>
  )
}
