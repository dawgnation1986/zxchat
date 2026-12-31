<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title', 'IM 控制台') · ZXChat IM</title>
    <link rel="stylesheet" href="/assets/im-admin.css?v={{ filemtime(public_path('assets/im-admin.css')) ?: time() }}">
</head>
<body class="im-body">
<header class="im-top">
    <a class="im-brand" href="/admin/im">
        <span class="im-brand-mark">Z</span>
        <span>ZXChat IM 控制台</span>
    </a>
    <nav class="im-tabs">
        <a class="im-tab {{ request()->is('admin/im') ? 'active' : '' }}" href="/admin/im">概览</a>
        <a class="im-tab {{ request()->is('admin/im/config*') ? 'active' : '' }}" href="/admin/im/config">配置中心</a>
        <a class="im-tab {{ request()->is('admin/im/groups*') ? 'active' : '' }}" href="/admin/im/groups">群聊管理</a>
        <a class="im-tab {{ request()->is('admin/im/transfers*') ? 'active' : '' }}" href="/admin/im/transfers">转账流水</a>
        <a class="im-tab {{ request()->is('admin/im/redpackets*') ? 'active' : '' }}" href="/admin/im/redpackets">红包流水</a>
        <a class="im-tab {{ request()->is('admin/im/gifts*') ? 'active' : '' }}" href="/admin/im/gifts">礼物</a>
        <a class="im-tab {{ request()->is('admin/im/moments*') ? 'active' : '' }}" href="/admin/im/moments">朋友圈</a>
        <a class="im-tab {{ request()->is('admin/im/files*') ? 'active' : '' }}" href="/admin/im/files">文件</a>
        <a class="im-tab {{ request()->is('admin/im/calls*') ? 'active' : '' }}" href="/admin/im/calls">通话</a>
    </nav>
    <div class="im-top-right">
        <span>{{ $adminUser->nickname ?? ($adminUser->username ?? '管理员') }}</span>
        <a href="/admin">旧后台</a>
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
</body>
</html>
