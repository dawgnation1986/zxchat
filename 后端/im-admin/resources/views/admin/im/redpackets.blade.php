@extends('admin.im.layout')
@section('title', '红包流水')
@section('content')
<div class="im-head">
    <div>
        <h1 class="im-title">红包流水</h1>
        <p class="im-sub">来源 <span class="im-mono">red_packets</span> · 最近 200 条</p>
    </div>
</div>
<div class="im-card im-table-wrap">
    <table class="im-table">
        <thead><tr><th>ID</th><th>场景</th><th>状态</th><th>发红包</th><th>领取人</th><th>金额</th><th>祝福语</th><th>封面</th><th>创建时间</th></tr></thead>
        <tbody>
        @forelse ($rows as $r)
            <tr>
                <td class="im-mono">#{{ $r->id }}</td>
                <td><span class="im-badge im-badge-muted">{{ $r->scene === 'group' ? '群红包' : '单聊红包' }}</span></td>
                <td>
                    @php
                        $label = [0 => '待领取', 1 => '已领取', 2 => '已过期退回'][(int)$r->status] ?? '未知';
                        $badge = [0 => 'im-badge-warn', 1 => 'im-badge-ok', 2 => 'im-badge-muted'][(int)$r->status] ?? 'im-badge-muted';
                    @endphp
                    <span class="im-badge {{ $badge }}">{{ $label }}</span>
                </td>
                <td>{{ $r->from_nickname ?: $r->from_username }}<span class="im-dim im-mono"> #{{ $r->from_id }}</span></td>
                <td>{{ $r->claimed_nickname ?: '—' }}</td>
                <td class="im-money">¥{{ number_format((float)$r->amount, 2) }}</td>
                <td class="im-ellipsis">{{ $r->greeting }}</td>
                <td class="im-dim">{{ $r->cover }}</td>
                <td class="im-dim im-nowrap">{{ $r->created_at }}</td>
            </tr>
        @empty
            <tr><td colspan="9"><div class="im-empty">暂无红包记录</div></td></tr>
        @endforelse
        </tbody>
    </table>
</div>
@endsection
