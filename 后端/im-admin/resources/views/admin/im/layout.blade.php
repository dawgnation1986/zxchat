<!DOCTYPE html>
<html lang="zh-CN" data-bs-theme="light">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title', 'ZXChat 管理后台') · ZXChat</title>
    {{-- 本地化开源后台模板 Tabler (MIT, 基于 Bootstrap 5) + 自定义样式；样式全部独立文件，无内联 style --}}
    <link rel="stylesheet" href="/vendor/tabler/tabler.min.css?v={{ filemtime(public_path('vendor/tabler/tabler.min.css')) ?: 1 }}">
    <link rel="stylesheet" href="/assets/im-admin.css?v={{ filemtime(public_path('assets/im-admin.css')) ?: time() }}">
</head>
<body class="im-body @hasSection('fullpage') im-body-full @endif">
@if (View::hasSection('fullpage'))
    <main class="im-main-full">
        @yield('content')
    </main>
@else
<div class="im-shell">
    <aside class="im-sidebar">
        <a class="im-side-brand" href="/im-admin">
            <span class="im-brand-mark">Z</span>
            <span class="im-side-brand-text">
                <strong>ZXChat</strong>
                <small>管理后台</small>
            </span>
        </a>
        <nav class="im-side-nav">
            <div class="im-side-group">总览</div>
            <a class="im-side-item {{ request()->is('im-admin') ? 'active' : '' }}" href="/im-admin"><span class="im-side-dot"></span>数据概览</a>

            <div class="im-side-group">配置</div>
            <a class="im-side-item {{ request()->is('im-admin/config*') ? 'active' : '' }}" href="/im-admin/config"><span class="im-side-dot"></span>IM 配置中心</a>

            <div class="im-side-group">运营</div>
            <a class="im-side-item {{ request()->is('im-admin/groups*') ? 'active' : '' }}" href="/im-admin/groups"><span class="im-side-dot"></span>群聊管理</a>
            <a class="im-side-item {{ request()->is('im-admin/moments*') ? 'active' : '' }}" href="/im-admin/moments"><span class="im-side-dot"></span>朋友圈</a>
            <a class="im-side-item {{ request()->is('im-admin/files*') ? 'active' : '' }}" href="/im-admin/files"><span class="im-side-dot"></span>文件与过期</a>

            <div class="im-side-group">资金</div>
            <a class="im-side-item {{ request()->is('im-admin/transfers*') ? 'active' : '' }}" href="/im-admin/transfers"><span class="im-side-dot"></span>转账流水</a>
            <a class="im-side-item {{ request()->is('im-admin/redpackets*') ? 'active' : '' }}" href="/im-admin/redpackets"><span class="im-side-dot"></span>红包流水</a>
            <a class="im-side-item {{ request()->is('im-admin/gifts*') ? 'active' : '' }}" href="/im-admin/gifts"><span class="im-side-dot"></span>礼物记录</a>

            <div class="im-side-group">通话</div>
            <a class="im-side-item {{ request()->is('im-admin/calls*') ? 'active' : '' }}" href="/im-admin/calls"><span class="im-side-dot"></span>通话记录</a>
        </nav>
        <div class="im-side-foot">
            <span class="im-side-user">{{ $adminUser->nickname ?? ($adminUser->username ?? '管理员') }}</span>
            <form method="post" action="/im-admin/logout" class="im-inline-form">
                @csrf
                <button class="im-logout" type="submit">退出</button>
            </form>
        </div>
    </aside>
    <div class="im-content">
        <header class="im-topbar">
            <div class="im-topbar-title">@yield('title', '数据概览')</div>
            <div class="im-topbar-right">
                <span class="im-dim">ZXChat 即时通讯管理后台</span>
            </div>
        </header>
        <main class="im-main">
            @if (session('msg'))
                <div class="im-alert im-alert-ok">{{ session('msg') }}</div>
            @endif
            @if (session('err'))
                <div class="im-alert im-alert-err">{{ session('err') }}</div>
            @endif
            @yield('content')
        </main>
    </div>
</div>
@endif
<script src="/vendor/tabler/tabler.min.js?v={{ filemtime(public_path('vendor/tabler/tabler.min.js')) ?: 1 }}"></script>
</body>
</html>
