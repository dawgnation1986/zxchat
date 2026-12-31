@extends('admin.im.layout')
@section('title', '朋友圈管理')
@section('content')
<div class="im-head">
    <div>
        <h1 class="im-title">朋友圈管理</h1>
        <p class="im-sub">来源 <span class="im-mono">moments</span> · 删除为软删，可恢复；动态流可见性由 im-server 校验（互关=好友）</p>
    </div>
    <form class="im-form-row" method="get" action="/admin/im/moments">
        <input class="im-input" type="text" name="q" value="{{ $q }}" placeholder="内容 / 作者昵称 / 动态ID">
        <button class="im-btn" type="submit">搜索</button>
    </form>
</div>
<div class="im-card im-table-wrap">
    <table class="im-table">
        <thead><tr><th>ID</th><th>作者</th><th>内容</th><th>图片</th><th>可见范围</th><th>互动</th><th>时间</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>
        @forelse ($rows as $r)
            @php $imgs = json_decode((string)$r->images, true); $imgCount = is_array($imgs) ? count($imgs) : 0; @endphp
            <tr>
                <td class="im-mono">#{{ $r->id }}</td>
                <td>{{ $r->nickname ?: $r->username }}<span class="im-dim im-mono"> #{{ $r->user_id }}</span></td>
                <td class="im-ellipsis" title="{{ $r->content }}">{{ $r->content ?: '—' }}</td>
                <td>{{ $imgCount ?: '—' }}</td>
                <td><span class="im-badge im-badge-muted">{{ ['public' => '公开', 'friends' => '好友', 'private' => '仅自己'][$r->visibility] ?? $r->visibility }}</span></td>
                <td class="im-dim">赞 {{ $r->likes_count }} · 评 {{ $r->comments_count }}</td>
                <td class="im-dim im-nowrap">{{ $r->created_at }}</td>
                <td>
                    @if ($r->deleted_at)
                        <span class="im-badge im-badge-danger">已删除</span>
                    @else
                        <span class="im-badge im-badge-ok">正常</span>
                    @endif
                </td>
                <td>
                    @if ($r->deleted_at)
                        <form class="im-inline-form" method="post" action="/admin/im/moments/{{ $r->id }}/restore">
                            @csrf
                            <button class="im-btn im-btn-sm" type="submit">恢复</button>
                        </form>
                    @else
                        <form class="im-inline-form" method="post" action="/admin/im/moments/{{ $r->id }}/delete">
                            @csrf
                            <button class="im-btn im-btn-sm im-btn-danger" type="submit">删除</button>
                        </form>
                    @endif
                </td>
            </tr>
        @empty
            <tr><td colspan="9"><div class="im-empty">暂无动态</div></td></tr>
        @endforelse
        </tbody>
    </table>
</div>
@endsection
