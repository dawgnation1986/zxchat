@extends('admin.im.layout')
@section('title', '礼物记录')
@section('content')
<div class="im-head">
    <div>
        <h1 class="im-title">礼物记录</h1>
        <p class="im-sub">来源 <span class="im-mono">gifts</span> · 最近 200 条（礼物 CRUD 见旧后台「商城商品」）</p>
    </div>
    <div class="im-actions"><a class="im-btn" href="/admin/goods">去商城商品</a></div>
</div>
<div class="im-card im-table-wrap">
    <table class="im-table">
        <thead><tr><th>ID</th><th>状态</th><th>送礼人</th><th>收礼人</th><th>礼物</th><th>价格</th><th>附言</th><th>时间</th></tr></thead>
        <tbody>
        @forelse ($rows as $r)
            <tr>
                <td class="im-mono">#{{ $r->id }}</td>
                <td>
                    @php
                        $label = [0 => '待收下', 1 => '已收下', 2 => '过期退回'][(int)$r->status] ?? '未知';
                        $badge = [0 => 'im-badge-warn', 1 => 'im-badge-ok', 2 => 'im-badge-muted'][(int)$r->status] ?? 'im-badge-muted';
                    @endphp
                    <span class="im-badge {{ $badge }}">{{ $label }}</span>
                </td>
                <td>{{ $r->from_nickname ?: $r->from_username }}<span class="im-dim im-mono"> #{{ $r->from_id }}</span></td>
                <td>{{ $r->to_nickname ?: $r->to_username }}<span class="im-dim im-mono"> #{{ $r->to_id }}</span></td>
                <td>{{ $r->goods_name }}</td>
                <td class="im-money">
                    @if ($r->price_currency === 'balance')
                        ¥{{ number_format((float)$r->price_balance, 2) }}
                    @else
                        {{ (int)$r->price }} 回生点
                    @endif
                </td>
                <td class="im-ellipsis">{{ $r->note }}</td>
                <td class="im-dim im-nowrap">{{ $r->created_at }}</td>
            </tr>
        @empty
            <tr><td colspan="8"><div class="im-empty">暂无礼物记录</div></td></tr>
        @endforelse
        </tbody>
    </table>
</div>
@endsection
