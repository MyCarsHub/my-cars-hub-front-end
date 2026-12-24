import { NgTemplateOutlet } from "@angular/common";
import { Component, Input, inject, input } from "@angular/core";
import { DockStore } from "../../core/dock/dock.store";
import { PastDueBanner } from "../../past-due-banner/past-due-banner";
import { PageTop } from "../page-top/page-top";
import { EaseHeight } from '../../core/ease-height/ease-height';
import { ScreenEntrance } from "./screen-entrance";

@Component({
    selector: 'app-default-page-layout',
    imports: [NgTemplateOutlet, PageTop, PastDueBanner, ScreenEntrance, EaseHeight],
    templateUrl: './default-page-layout.html',
    styleUrl: './default-page-layout.css'
})
export class DefaultPageLayout {
    @Input() title: string = ""
    @Input() description: string = ""
    /** O primeiro nome de quem entrou: no celular do visual novo, a tela inicial abre com "Olá," e ele. */
    readonly greeting = input<string | null>(null)

    protected readonly dock = inject(DockStore)
}
