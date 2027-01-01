using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AccentSteps.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddWordAssessments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "WordAssessments",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "text", nullable: false),
                    TakeId = table.Column<Guid>(type: "uuid", nullable: false),
                    WordId = table.Column<string>(type: "text", nullable: false),
                    TargetLocale = table.Column<string>(type: "text", nullable: false),
                    AssessedOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Passed = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WordAssessments", x => new { x.UserId, x.TakeId, x.WordId });
                    table.ForeignKey(
                        name: "FK_WordAssessments_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_WordAssessments_UserId_TargetLocale_WordId_AssessedOn",
                table: "WordAssessments",
                columns: new[] { "UserId", "TargetLocale", "WordId", "AssessedOn" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "WordAssessments");
        }
    }
}
