@extends('admin.im.layout')
@section('title', '概览')
@section('content')
<div class="im-head">
    <div>
        <h1 class="im-title">IM 概览</h1>
        <p class="im-sub">实时数据来自共享 MySQL；im-server {{ $bridgeOk ? '在线（内部接口已连通）' : '未连通（写操作将回退直连数据库，WS 实时广播稍后由 im-server 补齐）' }}</p>
    </div>
    <div class="im-actions">
        <a class="im-btn im-btn-primary" href="/admin/im/config">打开配置中心</a>
    </div>
</div>

<div class="im-grid im-grid-4">
    <div class="im-card im-stat">
        <div class="im-stat-label">活跃用户</div>
        <div class="im-stat-value">{{ number_format($stats['users']) }}</div>
        <div class="im-stat-hint">封禁/停用 {{ $stats['banned_users'] }} 人</div>
    </div>
    <div class="im-card im-stat im-stat-accent">
        <div class="im-stat-label">今日消息</div>
        <div class="im-stat-value">{{ number_format($stats['dm_today'] + $stats['group_today']) }}</div>
        <div class="im-stat-hint">单聊 {{ $stats['dm_today'] }} · 群聊 {{ $stats['group_today'] }}</div>
    </div>
    <div class="im-card im-stat">
        <div class="im-stat-label">群聊</div>
        <div class="im-stat-value">{{ number_format($stats['groups']) }}</div>
        <div class="im-stat-hint">存续中的群</div>
    </div>
    <div class="im-card im-stat">
        <div class="im-stat-label">朋友圈动态</div>
        <div class="im-stat-value">{{ number_format($stats['moments']) }}</div>
        <div class="im-stat-hint">未删除</div>
    </div>
    <div class="im-card im-stat">
        <div class="im-stat-label">文件（有效 / 过期）</div>
        <div class="im-stat-value">{{ $stats['files_active'] }} <span class="im-dim">/ {{ $stats['files_expired'] }}</span></div>
        <div class="im-stat-hint">占用 {{ number_format($stats['files_bytes'] / 1048576, 2) }} MB</div>
    </div>
    <div class="im-card im-stat">
        <div class="im-stat-label">转账</div>
        <div class="im-stat-value">{{ number_format($stats['transfer_total']) }}</div>
        <div class="im-stat-hint">待收款 {{ $stats['transfer_pending'] }} 笔 · 已收款 ¥{{ number_format($stats['transfer_amount'], 2) }}</div>
    </div>
    <div class="im-card im-stat">
        <div class="im-stat-label">红包</div>
        <div class="im-stat-value">{{ number_format($stats['redpackets']) }}</div>
        <div class="im-stat-hint">历史累计</div>
    </div>
    <div class="im-card im-stat im-stat-ok">
        <div class="im-stat-label">文件助手默认保留</div>
        <div class="im-stat-value">3 天</div>
        <div class="im-stat-hint">可在「配置中心 → 文件与有效期」修改</div>
    </div>
</div>

<h2 class="im-section-title">最近活跃的群聊</h2>
<div class="im-card im-table-wrap">
    <table class="im-table">
        <thead><tr><th>ID</th><th>群名称</th><th>群主</th><th>成员</th><th>状态</th><th>更新时间</th><th></th></tr></thead>
        <tbody>
        @forelse ($recentGroups as $g)
            <tr>
                <td class="im-mono">#{{ $g->id }}</td>
                <td class="im-strong">{{ $g->name }}</td>
                <td>{{ $g->owner_nickname ?: '—' }}</td>
                <td>{{ $g->members }}</td>
                <td>
                    @if ((int)$g->status === 1)
                        <span class="im-badge im-badge-ok">正常</span>
                    @else
                        <span class="im-badge im-badge-muted">已解散</span>
                    @endif
                </td>
                <td class="im-dim im-nowrap">{{ $g->updated_at }}</td>
                <td><a class="im-btn im-btn-sm im-btn-ghost" href="/admin/im/groups/{{ $g->id }}">查看</a></td>
            </tr>
        @empty
            <tr><td colspan="7"><div class="im-empty">暂无群聊</div></td></tr>
        @endforelse
        </tbody>
    </table>
</div>
@endsection
