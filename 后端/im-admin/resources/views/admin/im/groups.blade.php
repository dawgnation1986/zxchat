@extends('admin.im.layout')
@section('title', '群聊管理')
@section('content')
<div class="im-head">
    <div>
        <h1 class="im-title">群聊管理</h1>
        <p class="im-sub">禁言 / 踢人 / 删消息 / 解散与恢复 / 单群附件额度，操作走 im-server 内部接口并即时 WS 广播（im-server 不在线时回退直连数据库）。</p>
    </div>
    <form class="im-form-row" method="get" action="/admin/im/groups">
        <input class="im-input" type="text" name="q" value="{{ $q }}" placeholder="群名 / 群ID / 群主账号">
        <button class="im-btn" type="submit">搜索</button>
        @if ($q !== '')<a class="im-btn im-btn-ghost" href="/admin/im/groups">清除</a>@endif
    </form>
</div>

<div class="im-card im-table-wrap">
    <table class="im-table">
        <thead>
        <tr>
            <th>ID</th><th>群名称</th><th>群主</th><th>成员/待审</th><th>消息</th><th>入群方式</th><th>全员禁言</th><th>附件额度</th><th>状态</th><th>操作</th>
        </tr>
        </thead>
        <tbody>
        @forelse ($rows as $g)
            @php $effective = (int)$g->file_quota_mb > 0 ? min($imQuota, (int)$g->file_quota_mb) : $imQuota; @endphp
            <tr>
                <td class="im-mono">#{{ $g->id }}</td>
                <td><a class="im-strong" href="/admin/im/groups/{{ $g->id }}">{{ $g->name }}</a></td>
                <td>{{ $g->owner_nickname ?: '—' }}<div class="im-dim">{{ $g->owner_username }}</div></td>
                <td>{{ $g->members }}<span class="im-dim">@if ($g->pending > 0) / 待审 {{ $g->pending }}@endif</span></td>
                <td>{{ $g->messages }}</td>
                <td>{{ ['自由加入', '需审批', '仅邀请'][(int)$g->join_mode] ?? '自由加入' }}</td>
                <td>
                    @if ((int)$g->muted_all === 1)
                        <span class="im-badge im-badge-warn">已开启</span>
                    @else
                        <span class="im-badge im-badge-muted">关闭</span>
                    @endif
                </td>
                <td>{{ $effective }} MB<span class="im-dim">@if ((int)$g->file_quota_mb > 0)（单群 {{ $g->file_quota_mb }}）@endif</span></td>
                <td>
                    @if ((int)$g->status === 1)
                        <span class="im-badge im-badge-ok">正常</span>
                    @else
                        <span class="im-badge im-badge-muted">已解散</span>
                    @endif
                </td>
                <td class="im-nowrap">
                    <form class="im-inline-form" method="post" action="/admin/im/groups/{{ $g->id }}/action">
                        @csrf
                        @if ((int)$g->status === 1)
                            <input type="hidden" name="action" value="mute_all">
                            <input type="hidden" name="muted_all" value="{{ (int)$g->muted_all === 1 ? 0 : 1 }}">
                            <button class="im-btn im-btn-sm" type="submit">{{ (int)$g->muted_all === 1 ? '关闭全员禁言' : '全员禁言' }}</button>
                        @else
                            <input type="hidden" name="action" value="restore">
                            <button class="im-btn im-btn-sm" type="submit">恢复群聊</button>
                        @endif
                    </form>
                    <form class="im-inline-form" method="post" action="/admin/im/groups/{{ $g->id }}/action">
                        @csrf
                        <input type="hidden" name="action" value="set_quota">
                        <input class="im-input im-input-sm im-input-num" type="number" name="file_quota_mb" value="{{ (int)$g->file_quota_mb }}" min="0" max="{{ $imQuota }}" title="单群附件额度 MB（0=跟随全局 {{ $imQuota }}MB）">
                        <button class="im-btn im-btn-sm" type="submit">设额度</button>
                    </form>
                    @if ((int)$g->status === 1)
                        <form class="im-inline-form" method="post" action="/admin/im/groups/{{ $g->id }}/action">
                            @csrf
                            <input type="hidden" name="action" value="dissolve">
                            <button class="im-btn im-btn-sm im-btn-danger" type="submit">解散</button>
                        </form>
                    @endif
                </td>
            </tr>
        @empty
            <tr><td colspan="10"><div class="im-empty">没有找到群聊</div></td></tr>
        @endforelse
        </tbody>
    </table>
</div>
<p class="im-pagination-note">最多显示最近 100 个群聊；进入详情可看成员、消息与群文件，并做禁言/踢人/删消息。</p>
@endsection
