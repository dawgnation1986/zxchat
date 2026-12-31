<!DOCTYPE html>
<html lang="zh-CN" data-bs-theme="light">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title', 'ZXChat 管理后台') · ZXChat</title>
    {{-- 开源后台模板 Tabler (MIT) + 自定义组件样式；样式全部走独立文件，页面不写内联 style --}}
    <link rel="stylesheet" href="/vendor/tabler/tabler.min.css?v={{ filemtime(public_path('vendor/tabler/tabler.min.css')) ?: 1 }}">
    <link rel="stylesheet" href="/assets/im-admin.css?v={{ filemtime(public_path('assets/im-admin.css')) ?: time() }}">
</head>
<body class="im-body @hasSection('fullpage') im-body-full @endif">
@if (!View::hasSection('fullpage'))
<header class="im-top">
    <a class="im-brand" href="/im-admin">
        <span class="im-brand-mark">Z</span>
        <span>ZXChat 管理后台</span>
    </a>
    <nav class="im-tabs">
        <a class="im-tab {{ request()->is('im-admin') ? 'active' : '' }}" href="/im-admin">概览</a>
        <a class="im-tab {{ request()->is('im-admin/config*') ? 'active' : '' }}" href="/im-admin/config">配置中心</a>
        <a class="im-tab {{ request()->is('im-admin/groups*') ? 'active' : '' }}" href="/im-admin/groups">群聊管理</a>
        <a class="im-tab {{ request()->is('im-admin/transfers*') ? 'active' : '' }}" href="/im-admin/transfers">转账流水</a>
        <a class="im-tab {{ request()->is('im-admin/redpackets*') ? 'active' : '' }}" href="/im-admin/redpackets">红包流水</a>
        <a class="im-tab {{ request()->is('im-admin/gifts*') ? 'active' : '' }}" href="/im-admin/gifts">礼物</a>
        <a class="im-tab {{ request()->is('im-admin/moments*') ? 'active' : '' }}" href="/im-admin/moments">朋友圈</a>
        <a class="im-tab {{ request()->is('im-admin/files*') ? 'active' : '' }}" href="/im-admin/files">文件</a>
        <a class="im-tab {{ request()->is('im-admin/calls*') ? 'active' : '' }}" href="/im-admin/calls">通话</a>
    </nav>
    <div class="im-top-right">
        <span>{{ $adminUser->nickname ?? ($adminUser->username ?? '管理员') }}</span>
        <form method="post" action="/im-admin/logout" class="im-inline-form">
            @csrf
            <button class="im-logout" type="submit">退出</button>
        </form>
    </div>
</header>
@endif
<main class="@hasSection('fullpage') im-main-full @else im-main @endif">
    @if (session('msg') && !View::hasSection('fullpage'))
        <div class="im-alert im-alert-ok">{{ session('msg') }}</div>
    @endif
    @if (session('err') && !View::hasSection('fullpage'))
        <div class="im-alert im-alert-err">{{ session('err') }}</div>
    @endif
    @yield('content')
</main>
<script src="/vendor/tabler/tabler.min.js?v={{ filemtime(public_path('vendor/tabler/tabler.min.js')) ?: 1 }}"></script>
</body>
</html>
