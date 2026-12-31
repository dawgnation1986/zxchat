@extends('admin.im.layout')
@section('title', '转账流水')
@section('content')
<div class="im-head">
    <div>
        <h1 class="im-title">转账流水</h1>
        <p class="im-sub">来源 <span class="im-mono">transfers</span> · 已收款合计 ¥{{ number_format($sumAccepted, 2) }} · 仅站内余额流转，超时未收款自动退回</p>
    </div>
    <div class="im-actions">
        <a class="im-btn" href="/admin/im/transfers?export=csv{{ $status !== '' ? '&status=' . $status : '' }}">导出 CSV</a>
    </div>
</div>

<div class="im-toolbar">
    <div class="im-tabs-pill">
        <a class="{{ $status === '' ? 'active' : '' }}" href="/admin/im/transfers">全部</a>
        <a class="{{ $status === 'pending' ? 'active' : '' }}" href="/admin/im/transfers?status=pending">待收款（{{ $statusCounts['pending'] ?? 0 }}）</a>
        <a class="{{ $status === 'accepted' ? 'active' : '' }}" href="/admin/im/transfers?status=accepted">已收款（{{ $statusCounts['accepted'] ?? 0 }}）</a>
        <a class="{{ $status === 'refunded' ? 'active' : '' }}" href="/admin/im/transfers?status=refunded">已退还（{{ $statusCounts['refunded'] ?? 0 }}）</a>
        <a class="{{ $status === 'expired' ? 'active' : '' }}" href="/admin/im/transfers?status=expired">已过期退回（{{ $statusCounts['expired'] ?? 0 }}）</a>
    </div>
</div>

<div class="im-card im-table-wrap">
    <table class="im-table">
        <thead><tr><th>ID</th><th>状态</th><th>付款方</th><th>收款方</th><th>金额</th><th>留言</th><th>创建时间</th><th>有效期至</th><th>收款/退回时间</th></tr></thead>
        <tbody>
        @forelse ($rows as $r)
            <tr>
                <td class="im-mono">#{{ $r->id }}</td>
                <td>
                    @php
                        $badge = ['pending' => 'im-badge-warn', 'accepted' => 'im-badge-ok', 'refunded' => 'im-badge-muted', 'expired' => 'im-badge-danger'][$r->status] ?? 'im-badge-muted';
                        $label = ['pending' => '待收款', 'accepted' => '已收款', 'refunded' => '已退还', 'expired' => '超时退回'][$r->status] ?? $r->status;
                    @endphp
                    <span class="im-badge {{ $badge }}">{{ $label }}</span>
                </td>
                <td>{{ $r->from_nickname ?: $r->from_username }}<span class="im-dim im-mono"> #{{ $r->from_id }}</span></td>
                <td>{{ $r->to_nickname ?: $r->to_username }}<span class="im-dim im-mono"> #{{ $r->to_id }}</span></td>
                <td class="im-money">¥{{ number_format((float)$r->amount, 2) }}</td>
                <td class="im-ellipsis">{{ $r->note ?: '—' }}</td>
                <td class="im-dim im-nowrap">{{ $r->created_at }}</td>
                <td class="im-dim im-nowrap">{{ $r->expires_at }}</td>
                <td class="im-dim im-nowrap">{{ $r->accepted_at ?: ($r->refunded_at ?: '—') }}</td>
            </tr>
        @empty
            <tr><td colspan="9"><div class="im-empty">暂无转账记录</div></td></tr>
        @endforelse
        </tbody>
    </table>
</div>
@endsection
