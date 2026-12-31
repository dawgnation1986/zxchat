@extends('admin.im.layout')
@section('title', '通话记录')
@section('content')
<div class="im-head">
    <div>
        <h1 class="im-title">通话记录</h1>
        <p class="im-sub">来源 <span class="im-mono">calls</span> · 最近 200 条 · RTC（LiveKit）参数在「配置中心 → 通话与 RTC」修改</p>
    </div>
    <div class="im-actions"><a class="im-btn" href="/admin/im/config">RTC 配置</a></div>
</div>
<div class="im-card im-table-wrap">
    <table class="im-table">
        <thead><tr><th>ID</th><th>类型</th><th>状态</th><th>主叫</th><th>被叫</th><th>房间</th><th>接通</th><th>结束</th><th>结束方</th><th>创建时间</th></tr></thead>
        <tbody>
        @forelse ($rows as $r)
            <tr>
                <td class="im-mono">#{{ $r->id }}</td>
                <td>{{ (int)$r->type === 2 ? '视频' : '语音' }}</td>
                <td>
                    @php
                        $label = ['ringing' => '响铃中', 'active' => '通话中', 'ended' => '已结束', 'declined' => '已拒绝', 'canceled' => '已取消', 'missed' => '未接听'][$r->status] ?? $r->status;
                        $badge = ['ringing' => 'im-badge-warn', 'active' => 'im-badge-info', 'ended' => 'im-badge-ok', 'missed' => 'im-badge-danger', 'declined' => 'im-badge-muted', 'canceled' => 'im-badge-muted'][$r->status] ?? 'im-badge-muted';
                    @endphp
                    <span class="im-badge {{ $badge }}">{{ $label }}</span>
                </td>
                <td>{{ $r->caller_nickname ?: $r->caller_username }}<span class="im-dim im-mono"> #{{ $r->caller_id }}</span></td>
                <td>{{ $r->callee_nickname ?: $r->callee_username }}<span class="im-dim im-mono"> #{{ $r->callee_id }}</span></td>
                <td class="im-mono">{{ $r->room }}</td>
                <td class="im-dim im-nowrap">{{ $r->started_at ?: '—' }}</td>
                <td class="im-dim im-nowrap">{{ $r->ended_at ?: '—' }}</td>
                <td class="im-dim">{{ $r->ended_by ?: '—' }}</td>
                <td class="im-dim im-nowrap">{{ $r->created_at }}</td>
            </tr>
        @empty
            <tr><td colspan="10"><div class="im-empty">暂无通话记录</div></td></tr>
        @endforelse
        </tbody>
    </table>
</div>
@endsection
